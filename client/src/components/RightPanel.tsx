import React, { useMemo, useState } from 'react';
import { Nation, Strait } from '../types';
import { X, TrendingUp, Lightbulb, Anchor, Package } from 'lucide-react';
import { audioEngine } from '../audio/AudioEngine';

interface RightPanelProps {
  playerNation: Nation | null;
  straits: Record<string, Strait>;
  nations: Record<string, Nation>;
  isOpen: boolean;
  onClose: () => void;
  onSelectStrait: (strait: Strait) => void;
}

type RightTabId = 'economy' | 'tech' | 'straits';

const TABS: ReadonlyArray<{ id: RightTabId; name: string; icon: React.ReactNode }> = [
  { id: 'economy', name: 'Waren', icon: <Package size={11} className="shrink-0" /> },
  { id: 'tech', name: 'Forschung', icon: <Lightbulb size={11} className="shrink-0" /> },
  { id: 'straits', name: 'Meerengen', icon: <Anchor size={11} className="shrink-0" /> }
];

// 17th Century Historical Tech Tree
const TECH_TREE_1618: ReadonlyArray<{
  id: string;
  cat: string;
  name: string;
  desc: string;
  cost: number;
  completed: boolean;
  progress?: number;
}> = [
  { id: 'heliocentrism', cat: 'Wissenschaft', name: 'Sternkunde & Naturphilosophie (Kepler)', desc: '+15% Forschungstempo, +10% Staatsverwaltung', cost: 120, completed: true },
  { id: 'crop_rotation', cat: 'Agrar', name: 'Dreifelderwirtschaft & Drainage', desc: '+20% Getreideertrag in allen Provinzen', cost: 160, completed: true },
  { id: 'tercio_tactics', cat: 'Militär', name: 'Niederländische & Spanische Heeresreform', desc: 'Verfeinerte Piken- und Musketierfeuerkraft', cost: 240, completed: false, progress: 70 },
  { id: 'cartography', cat: 'Navigation', name: 'Kupferstich-Kartographie & Sextant', desc: 'Sichere Seewege und erhöhte Hafenzölle', cost: 260, completed: false, progress: 35 },
  { id: 'double_entry', cat: 'Handel', name: 'Kaufmannsbuchführung & Wechselbriefe', desc: '+25% Handelseffizienz in allen Marktzentren', cost: 300, completed: false, progress: 0 },
  { id: 'bastion_fortress', cat: 'Militär', name: 'Festungsbaukunst & Sternbastionen', desc: 'Schanzenanlagen gegen schweres Belagerungsgeschütz', cost: 380, completed: false, progress: 0 }
];

const GOODS_1618: ReadonlyArray<{
  name: string;
  basePrice: number;
  status: string;
  trend: 'stabil' | 'steigend';
}> = [
  { name: 'Getreide & Korn', basePrice: 1.2, status: '+140t Überschuss', trend: 'stabil' },
  { name: 'Bauholz & Teer', basePrice: 2.1, status: '-20t Nachfrage', trend: 'steigend' },
  { name: 'Eisen & Waffenschmiede', basePrice: 3.6, status: 'Gedeckt', trend: 'stabil' },
  { name: 'Salpeter & Schwarzpulver', basePrice: 5.5, status: 'Kriegsnachfrage', trend: 'steigend' },
  { name: 'Feintuch & Wollwaren', basePrice: 2.9, status: '+60t Export', trend: 'stabil' }
];

export const RightPanel: React.FC<RightPanelProps> = React.memo(({
  playerNation,
  straits,
  nations,
  isOpen,
  onClose,
  onSelectStrait
}) => {
  const [activeTab, setActiveTab] = useState<RightTabId>('economy');

  const straitList = useMemo(() => Object.values(straits), [straits]);

  if (!isOpen || !playerNation) return null;

  const handleClose = () => {
    audioEngine.playSfx('panelClose');
    onClose();
  };

  const handleTabChange = (tabId: RightTabId) => {
    if (tabId !== activeTab) {
      audioEngine.playSfx('clickSecondary');
      setActiveTab(tabId);
    }
  };

  const handleSelectStrait = (strait: Strait) => {
    audioEngine.playSfx('straitToll');
    onSelectStrait(strait);
  };

  const researchPoints = playerNation.researchPoints ?? 0;

  return (
    <aside
      aria-label="Handelskammer"
      className="px-panel fixed top-12 right-2 bottom-10 w-[320px] sm:w-[340px] max-w-[calc(100vw-1rem)] z-40 bg-[#14110f] border border-[#6e5932] rounded-[2px] flex flex-col overflow-hidden animate-slide-in-right select-none font-sans-ui text-[#e8dec6]"
    >
      {/* Header */}
      <div className="px-header h-10 shrink-0 bg-[#191512] border-b border-[#6e5932]/60 px-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <TrendingUp size={14} className="text-[#c4a052] shrink-0" />
          <div className="min-w-0">
            <h2 className="font-royal font-semibold text-[#e8dec6] text-[13px] leading-none truncate">
              Handelskammer
            </h2>
            <span className="text-[10px] text-[#8a7d66] leading-none mt-0.5 block truncate">
              {playerNation.name}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={handleClose}
          className="p-1 rounded-[2px] text-[#8a7d66] hover:text-[#e8dec6] hover:bg-[#2a2318] transition-colors shrink-0 cursor-pointer"
          title="Schließen"
          aria-label="Panel schließen"
        >
          <X size={14} />
        </button>
      </div>

      {/* Tabs */}
      <div className="px-tabs flex shrink-0 bg-[#0f0c0a] border-b border-[#6e5932]/50">
        {TABS.map(t => (
          <button
            type="button"
            key={t.id}
            onClick={() => handleTabChange(t.id)}
            className={`flex-1 py-2 px-1 flex items-center justify-center gap-1 text-[10px] uppercase tracking-[0.05em] font-medium whitespace-nowrap min-w-0 border-b-2 transition-colors cursor-pointer ${
              activeTab === t.id
                ? 'text-[#c4a052] border-[#c4a052] bg-[#191512]'
                : 'text-[#8a7d66] border-transparent hover:text-[#c2b49a] hover:bg-[#191512]/60'
            }`}
          >
            {t.icon}
            <span className="truncate">{t.name}</span>
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto text-[11px]">
        {/* ECONOMY & TRADE LEDGER */}
        {activeTab === 'economy' && (
          <div>
            <div className="px-3 py-1.5 bg-[#0f0c0a] border-b border-[#6e5932]/35 grid grid-cols-[1fr_64px_56px] gap-2 text-[9px] uppercase tracking-[0.08em] text-[#8a7d66]">
              <span>Ware</span>
              <span className="text-right">Preis</span>
              <span className="text-right">Trend</span>
            </div>

            <div className="divide-y divide-[#6e5932]/25">
              {GOODS_1618.map(g => (
                <div
                  key={g.name}
                  className="px-row px-3 py-2 grid grid-cols-[1fr_64px_56px] items-center gap-2 hover:bg-[#1f1a15] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-[#e8dec6] truncate leading-tight">
                      {g.name}
                    </div>
                    <div className="text-[10px] text-[#8a7d66] truncate leading-tight">
                      {g.status}
                    </div>
                  </div>
                  <span className="text-[11px] font-medium text-[#e8dec6] text-right tabular-nums">
                    {g.basePrice.toFixed(2)} ₳
                  </span>
                  <span
                    className={`text-[10px] text-right capitalize ${
                      g.trend === 'steigend' ? 'text-[#c9a456]' : 'text-[#6ea36a]'
                    }`}
                  >
                    {g.trend}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 1618 HISTORICAL TECH TREE */}
        {activeTab === 'tech' && (
          <div>
            <div className="px-3 py-2 bg-[#0f0c0a] border-b border-[#6e5932]/35 flex items-center justify-between gap-2">
              <span className="text-[9px] uppercase tracking-[0.08em] text-[#8a7d66]">
                Forschungspunkte
              </span>
              <span className="text-[11px] font-medium text-[#c4a052] tabular-nums shrink-0">
                {researchPoints} RP
              </span>
            </div>

            <div className="divide-y divide-[#6e5932]/25">
              {TECH_TREE_1618.map(tech => (
                <div key={tech.id} className="px-3 py-2.5 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <span className="text-[11px] font-medium text-[#e8dec6] leading-snug block">
                        {tech.name}
                      </span>
                      <span className="inline-block mt-1 px-1.5 py-0.5 rounded-[2px] bg-[#191512] text-[#8a7d66] text-[9px] uppercase tracking-[0.05em] border border-[#6e5932]/35">
                        {tech.cat}
                      </span>
                    </div>
                    {tech.completed ? (
                      <span className="text-[10px] text-[#6ea36a] tabular-nums shrink-0 pt-0.5">
                        Erforscht
                      </span>
                    ) : (
                      <span className="text-[10px] text-[#c2b49a] tabular-nums shrink-0 pt-0.5">
                        {tech.progress ?? 0}% · {tech.cost} RP
                      </span>
                    )}
                  </div>

                  <p className="text-[10px] text-[#8a7d66] leading-snug">{tech.desc}</p>

                  {!tech.completed && (
                    <div className="px-bar w-full h-1 bg-[#0f0c0a] border border-[#6e5932]/30 rounded-none overflow-hidden pt-0">
                      <div
                        className="h-full bg-[#c4a052]"
                        style={{ width: `${tech.progress ?? 0}%` }}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* STRAITS & CHOKEPOINTS */}
        {activeTab === 'straits' && (
          <div>
            <div className="px-3 py-1.5 bg-[#0f0c0a] border-b border-[#6e5932]/35 flex items-center justify-between text-[9px] uppercase tracking-[0.08em] text-[#8a7d66]">
              <span>Meerenge & Kontrolle</span>
              <span>Zoll</span>
            </div>

            {straitList.length === 0 ? (
              <div className="px-3 py-6 text-center text-[11px] text-[#8a7d66]">
                Keine strategischen Meerengen verzeichnet.
              </div>
            ) : (
              <div className="divide-y divide-[#6e5932]/25">
                {straitList.map(strait => {
                  const controller = strait.controllingNation ? nations[strait.controllingNation] : null;

                  return (
                    <button
                      type="button"
                      key={strait.id}
                      onClick={() => handleSelectStrait(strait)}
                      className="px-row w-full text-left px-3 py-2 cursor-pointer hover:bg-[#1f1a15] focus-visible:outline-none focus-visible:bg-[#2a2318] transition-colors group space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-[#e8dec6] group-hover:text-[#c4a052] truncate min-w-0 transition-colors">
                          {strait.name}
                        </span>
                        <span
                          className={`text-[9px] uppercase tracking-[0.05em] px-1.5 py-0.5 rounded-[2px] border shrink-0 ${
                            strait.isBlockaded
                              ? 'bg-[#2a1715] text-[#c77870] border-[#8a3c35]/60'
                              : 'bg-[#152216] text-[#6ea36a] border-[#436942]/60'
                          }`}
                        >
                          {strait.isBlockaded ? 'Blockiert' : 'Offen'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span className="text-[#8a7d66] truncate min-w-0">
                          Kontrolle: <span className="text-[#c2b49a]">{controller ? controller.name : 'Neutral'}</span>
                        </span>
                        <span className="text-[#c4a052] font-medium shrink-0 tabular-nums">
                          {strait.tollRateGoldPerShip} ₳/Schiff
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
});
