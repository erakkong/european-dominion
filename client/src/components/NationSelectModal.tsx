import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Nation } from '../types';
import { audioEngine } from '../audio/AudioEngine';
import { X, Search, Crown } from 'lucide-react';

interface NationSelectModalProps {
  isOpen: boolean;
  nations: Record<string, Nation>;
  currentNationTag: string;
  onClose: () => void;
  onSelectNation: (tag: string) => void;
}

export const NationSelectModal = React.memo<NationSelectModalProps>(({
  isOpen,
  nations,
  currentNationTag,
  onClose,
  onSelectNation
}) => {
  const [search, setSearch] = useState('');

  const handleClose = useCallback(() => {
    audioEngine.playSfx('panelClose');
    onClose();
  }, [onClose]);

  const handleSelect = useCallback((tag: string) => {
    audioEngine.playSfx('fanfare');
    onSelectNation(tag);
    onClose();
  }, [onSelectNation, onClose]);

  // Escape key handler
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleClose]);

  const sortedNations = useMemo(
    () => Object.values(nations).sort((a, b) => b.provincesCount - a.provincesCount),
    [nations]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sortedNations;
    return sortedNations.filter((n) =>
      n.name.toLowerCase().includes(q) ||
      n.tag.toLowerCase().includes(q) ||
      (n.ruler?.name || '').toLowerCase().includes(q)
    );
  }, [sortedNations, search]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="nation-select-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
      onWheel={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a0806]/80 p-4 overscroll-contain"
    >
      <div className="w-[680px] max-w-[95vw] max-h-[88vh] px-panel rounded-[2px] bg-[#191512] border border-[#6e5932] shadow-2xl overflow-hidden flex flex-col font-sans-ui">
        {/* Header */}
        <div className="px-header px-4 py-2.5 flex items-center justify-between shrink-0 bg-[#14110f] border-b border-[#6e5932]">
          <div className="flex items-center gap-2.5 min-w-0">
            <Crown size={16} className="text-[#c4a052] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="nation-select-modal-title"
                className="font-royal font-semibold text-[#e8dec6] text-[14px] leading-tight truncate"
              >
                Wähle dein Europäisches Herrscherhaus
              </h2>
              <span className="text-[11px] font-sans-ui text-[#8a7d66] tabular-nums block leading-tight mt-0.5">
                {sortedNations.length} historische Staaten und Dynastien im Europa von 1618
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="px-btn p-1 rounded-[2px] text-[#8a7d66] hover:text-[#e8dec6] border border-transparent hover:border-[#6e5932] transition-colors shrink-0"
            aria-label="Dialog schließen"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>

        {/* Search */}
        <div className="px-3 py-2 border-b border-[#6e5932]/50 bg-[#0f0c0a] shrink-0">
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8a7d66] pointer-events-none" aria-hidden="true" />
            <input
              type="text"
              placeholder="Land, Kürzel oder Herrscher suchen (z.B. Preußen, Frankreich, Habsburg)"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="px-input w-full pl-8 pr-3 py-1.5 rounded-[2px] bg-[#14110f] border border-[#6e5932]/70 text-[#e8dec6] placeholder:text-[#8a7d66] text-xs font-sans-ui focus:outline-none focus:border-[#c4a052]"
            />
          </div>
        </div>

        {/* 2-Column Ledger List */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-2 bg-[#14110f] grid grid-cols-1 sm:grid-cols-2 gap-x-2 gap-y-0 content-start text-xs font-sans-ui">
          {filtered.length === 0 ? (
            <div className="col-span-full py-10 text-center text-[#8a7d66] font-sans-ui text-xs">
              Kein Herrscherhaus für „{search}“ gefunden.
            </div>
          ) : (
            filtered.map((n) => {
              const isSelected = n.tag === currentNationTag;
              const rulerName = n.ruler?.name || 'Unbekannt';
              const rulerDynasty = n.ruler?.dynasty ? ` (${n.ruler.dynasty})` : '';

              return (
                <button
                  key={n.tag}
                  type="button"
                  onClick={() => handleSelect(n.tag)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-[2px] cursor-pointer transition-colors flex items-center gap-2.5 ${
                    isSelected
                      ? 'bg-[#261f17] border border-[#c4a052]'
                      : 'border border-transparent border-b-[#6e5932]/25 hover:bg-[#1e1914] hover:border-[#6e5932]/50'
                  }`}
                >
                  <img
                    src={n.flag}
                    alt={`${n.name} Flagge`}
                    loading="lazy"
                    decoding="async"
                    className="w-6 h-4 object-cover rounded-[1px] border border-[#6e5932]/60 shrink-0 bg-[#0f0c0a]"
                    onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                  />
                  <div className="overflow-hidden flex-1 min-w-0">
                    <div className={`font-sans-ui font-semibold text-xs truncate leading-tight ${isSelected ? 'text-[#c4a052]' : 'text-[#e8dec6]'}`}>
                      {n.name}
                    </div>
                    <div className="font-sans-ui text-[10px] text-[#c2b49a] truncate leading-tight mt-0.5">
                      {rulerName}{rulerDynasty}
                    </div>
                  </div>
                  <div className="shrink-0 text-right tabular-nums pl-1">
                    <div className="text-[11px] font-medium text-[#e8dec6] leading-tight">
                      {n.provincesCount}
                    </div>
                    <div className="text-[9px] text-[#8a7d66] uppercase tracking-wider leading-tight">
                      Provinzen
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-footer px-4 py-2 flex items-center justify-between shrink-0 bg-[#14110f] border-t border-[#6e5932]">
          <span className="text-[11px] text-[#8a7d66] font-sans-ui tabular-nums">
            {filtered.length} von {sortedNations.length} Staaten
          </span>
          <button
            type="button"
            onClick={handleClose}
            className="px-btn text-xs font-sans-ui px-3 py-1 rounded-[2px] bg-[#191512] border border-[#6e5932] text-[#e8dec6] hover:border-[#c4a052] transition-colors"
          >
            Schließen
          </button>
        </div>
      </div>
    </div>
  );
});
NationSelectModal.displayName = 'NationSelectModal';
