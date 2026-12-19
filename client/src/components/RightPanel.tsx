import React, { useMemo, useState } from 'react';
import { Nation, Strait } from '../types';
import { X, TrendingUp, Lightbulb, Anchor, Package, CheckCircle2 } from 'lucide-react';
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
  { id: 'economy', name: 'Waren', icon: <Package size={12} className="shrink-0" /> },
  { id: 'tech', name: 'Forschung', icon: <Lightbulb size={12} className="shrink-0" /> },
  { id: 'straits', name: 'Meerengen', icon: <Anchor size={12} className="shrink-0" /> }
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
  { id: 'crop_rotation', cat: 'Landwirtschaft', name: 'Dreifelderwirtschaft & Drainage', desc: '+20% Getreideertrag in allen Provinzen', cost: 160, completed: true },
  { id: 'tercio_tactics', cat: 'Militär', name: 'Niederländische & Spanische Heeresreform', desc: 'Verfeinerte Piken- und Musketierfeuerkraft', cost: 240, completed: false, progress: 70 },
  { id: 'cartography', cat: 'Navigation', name: 'Kupferstich-Kartographie & Sextant', desc: 'Sichere Seewege und erhöhte Hafenzölle', cost: 260, completed: false, progress: 35 },
  { id: 'double_entry', cat: 'Handel', name: 'Kaufmannsbuchführung & Wechselbriefe', desc: '+25% Handelseffizienz in allen Marktzentren', cost: 300, completed: false, progress: 0 },
  { id: 'bastion_fortress', cat: 'Militär', name: 'Festungsbaukunst & Sternbastionen', desc: 'Mächtige Schanzenanlagen gegen schweres Belagerungsgeschütz', cost: 380, completed: false, progress: 0 }
];

const GOODS_1618: ReadonlyArray<{
  name: string;
  basePrice: number;
  status: string;
  trend: 'stabil' | 'steigend';
}> = [
  { name: 'Getreide & Korn', basePrice: 1.2, status: 'Hoher Ertrag (+140t)', trend: 'stabil' },
  { name: 'Bauholz & Teer', basePrice: 2.1, status: 'Starke Nachfrage (-20t)', trend: 'steigend' },
  { name: 'Eisen & Waffenschmiede', basePrice: 3.6, status: 'Militärisch gedeckt', trend: 'stabil' },
  { name: 'Salpeter & Schwarzpulver', basePrice: 5.5, status: 'Kriegsnachfrage hoch', trend: 'steigend' },
  { name: 'Feintuch & Wollwaren', basePrice: 2.9, status: 'Exportware (+60t)', trend: 'stabil' }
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
      aria-label="Wirtschaft und Handel"
      className="fixed top-14 right-3 bottom-12 w-[calc(100vw-1.5rem)] max-w-88 sm:w-96 sm:max-w-none z-40 imperial-panel rounded-lg shadow-2xl flex flex-col overflow-hidden animate-slide-in-right select-none border border-amber-500/40"
    >
      {/* Header */}
      <div className="imperial-header p-3.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-1.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 shrink-0">
            <TrendingUp size={16} />
          </div>
          <div className="min-w-0">
            <h2 className="font-royal font-bold text-amber-300 text-sm md:text-base leading-none truncate">
              Handelskammer & Finanzen
            </h2>
            <span className="text-[11px] text-slate-300 font-parchment italic mt-0.5 block truncate">
              Wirtschaftsraum & Technologien
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={handleClose}
          className="p-1.5 rounded text-slate-400 hover:text-amber-300 hover:bg-slate-800 transition shrink-0"
          title="Schließen"
          aria-label="Panel schließen"
        >
          <X size={16} />
        </button>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-amber-500/30 bg-slate-950 text-xs font-royal">
        {TABS.map(t => (
          <button
            type="button"
            key={t.id}
            onClick={() => handleTabChange(t.id)}
            className={`flex-1 py-2 px-1.5 font-bold flex items-center justify-center gap-1.5 transition text-[11px] whitespace-nowrap min-w-0 ${
              activeTab === t.id
                ? 'text-amber-300 border-b-2 border-amber-400 bg-amber-500/10'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/50'
            }`}
          >
            {t.icon}
            <span className="truncate">{t.name}</span>
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
        {/* ECONOMY & TRADE */}
        {activeTab === 'economy' && (
          <div className="space-y-3">
            <div className="p-3 rounded imperial-card border-amber-500/30">
              <span className="text-[10px] text-amber-400 font-royal font-bold uppercase tracking-wider block mb-1">
                Kaufmannsordnung & Zölle
              </span>
              <div className="font-royal font-bold text-slate-100 text-sm truncate">
                Wirtschafts- und Binnenmarkt von {playerNation.name}
              </div>
              <p className="text-[11px] text-slate-300 font-sans-ui mt-1 leading-relaxed">
                Der freie Warenverkehr innerhalb der Grenzen stärkt den Wohlstand der Städte. Seezölle und Grenztarife sichern den fürstlichen Staatsschatz.
              </p>
            </div>

            <div className="space-y-2">
              <span className="text-[10px] text-slate-400 font-royal font-bold uppercase tracking-wider block">
                Zentrale Handelsgüter der Epoche
              </span>

              {GOODS_1618.map(g => (
                <div key={g.name} className="p-2.5 rounded imperial-card flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-royal font-bold text-slate-100 text-xs truncate">{g.name}</div>
                    <div className="text-[10px] text-slate-400 font-sans-ui mt-0.5 truncate">{g.status}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-mono font-bold text-amber-300 text-xs block tabular-nums">
                      {g.basePrice.toFixed(2)} ₳
                    </span>
                    <span
                      className={`text-[9px] font-sans-ui capitalize ${
                        g.trend === 'steigend' ? 'text-amber-400' : 'text-emerald-400'
                      }`}
                    >
                      {g.trend}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 1618 HISTORICAL TECH TREE */}
        {activeTab === 'tech' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] text-slate-400 font-royal font-bold uppercase tracking-wider truncate">
                Fortschritt der Wissenschaften & Künste
              </span>
              <span className="text-[10px] font-mono font-bold text-sky-300 shrink-0 tabular-nums">
                {researchPoints} RP
              </span>
            </div>

            {TECH_TREE_1618.map(tech => (
              <div key={tech.id} className="p-2.5 rounded imperial-card space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <span className="font-royal font-bold text-slate-100 text-xs block truncate">
                      {tech.name}
                    </span>
                    <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-slate-950 text-amber-400 text-[9px] border border-amber-500/20 font-royal">
                      {tech.cat}
                    </span>
                  </div>
                  {tech.completed ? (
                    <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-400 font-mono shrink-0">
                      <CheckCircle2 size={12} className="shrink-0" /> Erforscht
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold text-amber-400 font-mono shrink-0 tabular-nums">
                      {tech.progress ?? 0}% ({tech.cost} RP)
                    </span>
                  )}
                </div>

                <p className="text-[11px] text-slate-300 font-sans-ui">{tech.desc}</p>

                {!tech.completed && (
                  <div className="w-full bg-slate-950 h-1.5 rounded-full overflow-hidden border border-amber-500/30 mt-1">
                    <div
                      className="bg-gradient-to-r from-amber-500 to-amber-300 h-full"
                      style={{ width: `${tech.progress ?? 0}%` }}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* STRAITS & CHOKEPOINTS */}
        {activeTab === 'straits' && (
          <div className="space-y-2.5">
            <span className="text-[10px] text-slate-400 font-royal font-bold uppercase tracking-wider block">
              Strategische Meerengen & Passagen
            </span>

            {straitList.length === 0 ? (
              <div className="p-3 rounded imperial-card text-center text-[11px] text-slate-400 font-parchment italic">
                Derzeit sind keine strategischen Meerengen verzeichnet.
              </div>
            ) : (
              straitList.map(strait => {
                const controller = strait.controllingNation ? nations[strait.controllingNation] : null;

                return (
                  <button
                    type="button"
                    key={strait.id}
                    onClick={() => handleSelectStrait(strait)}
                    className="w-full text-left p-2.5 rounded imperial-card cursor-pointer hover:border-amber-400/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-amber-400 transition group space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-royal font-bold text-amber-300 group-hover:text-amber-200 text-xs truncate min-w-0">
                        {strait.name}
                      </span>
                      <span
                        className={`text-[10px] font-bold font-mono px-1.5 py-0.5 rounded border shrink-0 ${
                          strait.isBlockaded
                            ? 'bg-rose-950/80 text-rose-300 border-rose-500/50'
                            : 'bg-emerald-950/80 text-emerald-300 border-emerald-500/50'
                        }`}
                      >
                        {strait.isBlockaded ? 'Blockiert' : 'Offen'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300 font-sans-ui">
                      <span className="truncate min-w-0">
                        Kontrolle: <strong className="text-slate-100">{controller ? controller.name : 'Neutral'}</strong>
                      </span>
                      <span className="font-mono text-amber-400 font-bold shrink-0 tabular-nums">
                        {strait.tollRateGoldPerShip} ₳ / Schiff
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>
    </aside>
  );
});
