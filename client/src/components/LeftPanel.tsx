import React, { useMemo, useState } from 'react';
import { Nation } from '../types';
import { X, Crown, Scale, HeartHandshake, ScrollText } from 'lucide-react';
import { audioEngine } from '../audio/AudioEngine';

interface LeftPanelProps {
  playerNation: Nation | null;
  nations: Record<string, Nation>;
  isOpen: boolean;
  onClose: () => void;
}

type LeftTabId = 'politics' | 'dynasty' | 'diplomacy' | 'missions';

const TABS: ReadonlyArray<{ id: LeftTabId; name: string; icon: React.ReactNode }> = [
  { id: 'politics', name: 'Gesetze', icon: <Scale size={12} className="shrink-0" /> },
  { id: 'dynasty', name: 'Dynastie', icon: <Crown size={12} className="shrink-0" /> },
  { id: 'diplomacy', name: 'Diplomatie', icon: <HeartHandshake size={12} className="shrink-0" /> },
  { id: 'missions', name: 'Ziele', icon: <ScrollText size={12} className="shrink-0" /> }
];

const MISSIONS: ReadonlyArray<{
  title: string;
  desc: string;
  reward: string;
  progress: number;
}> = [
  {
    title: 'Konsolidierung des Kernreiches',
    desc: 'Sichert die Grenzen gegen Übergriffe und baut die Residenzstadt zur Prachtmetropole aus.',
    reward: '+50 Prestige, +15% Steuern',
    progress: 80
  },
  {
    title: 'Herrschaft über die Fluss- & Seezölle',
    desc: 'Kontrolliert die strategischen Wasserwege und baut Seehäfen an den Küsten aus.',
    reward: '+25% Handelsvolumen',
    progress: 50
  },
  {
    title: 'Die Kaiserkrone Europas',
    desc: 'Erlangt den obersten Großmachtstatus durch Bündnisse und militärische Vorherrschaft.',
    reward: 'Kaiserliche Hegemonie!',
    progress: 30
  }
];

const FLAG_FALLBACK_SRC =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='16' viewBox='0 0 24 16'%3E%3Crect width='24' height='16' rx='2' fill='%231e293b'/%3E%3Cpath d='M0 8h24M12 0v16' stroke='%23d97706' stroke-width='2' stroke-opacity='0.6'/%3E%3C/svg%3E";

export const LeftPanel: React.FC<LeftPanelProps> = React.memo(({
  playerNation,
  nations,
  isOpen,
  onClose
}) => {
  const [activeTab, setActiveTab] = useState<LeftTabId>('politics');

  const otherNations = useMemo(() => {
    if (!playerNation) return [];
    return Object.values(nations)
      .filter(n => n.tag !== playerNation.tag)
      .slice(0, 10);
  }, [nations, playerNation]);

  if (!isOpen || !playerNation) return null;

  const handleClose = () => {
    audioEngine.playSfx('panelClose');
    onClose();
  };

  const handleTabChange = (tabId: LeftTabId) => {
    if (tabId !== activeTab) {
      audioEngine.playSfx('clickSecondary');
      setActiveTab(tabId);
    }
  };

  const ruler = playerNation.ruler;
  const rulerTraits = ruler?.traits ?? [];
  const laws = playerNation.laws;

  return (
    <aside
      aria-label="Staatsrat und Hofstaat"
      className="fixed top-14 left-3 bottom-12 w-[calc(100vw-1.5rem)] max-w-88 sm:w-96 sm:max-w-none z-40 imperial-panel rounded-lg shadow-2xl flex flex-col overflow-hidden animate-slide-in-left select-none border border-amber-500/40"
    >
      {/* Header */}
      <div className="imperial-header p-3.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-1.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 shrink-0">
            <Crown size={16} />
          </div>
          <div className="min-w-0">
            <h2 className="font-royal font-bold text-amber-300 text-sm md:text-base leading-none truncate">
              Staatsrat & Hofstaat
            </h2>
            <span className="text-[11px] text-slate-300 font-parchment italic mt-0.5 block truncate">
              Regentschaft von {playerNation.name}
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
            className={`flex-1 py-2 px-1 font-bold flex items-center justify-center gap-1 transition text-[10px] sm:text-[11px] whitespace-nowrap min-w-0 ${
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
        {/* POLITICS & LAWS */}
        {activeTab === 'politics' && (
          <div className="space-y-3">
            <div className="p-3 rounded imperial-card border-amber-500/30">
              <span className="text-[10px] text-amber-400 font-royal font-bold uppercase tracking-wider block mb-1">
                Staatsordnung des Jahres 1618
              </span>
              <div className="font-royal font-bold text-slate-100 text-sm truncate">
                {playerNation.government}
              </div>
              <p className="text-[11px] text-slate-300 font-sans-ui mt-1 leading-relaxed">
                Der Monarch regiert mit fürstlicher Autorität über Lehnswesen, Finanzen, Bündnisse und Kriegszüge.
              </p>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-slate-400 font-royal font-bold uppercase tracking-wider">
                  Grundgesetze & Verordnungen
                </span>
                <span className="text-[9px] text-slate-500 font-sans-ui uppercase tracking-wider shrink-0">
                  Nur Ansicht
                </span>
              </div>

              {[
                { title: 'Fürstliche Macht & Regentschaft', active: laws?.power, options: ['Absolutismus', 'Ständeversammlung', 'Konstitutionell'] },
                { title: 'Wirtschafts- & Handelsordnung', active: laws?.economy, options: ['Merkantilismus', 'Freihandel', 'Protektionismus'] },
                { title: 'Ständische Gesellschaft', active: laws?.society, options: ['Adelsprivilegien', 'Bürgerrechte', 'Zunftordnung'] },
                { title: 'Militär- & Wehrverfassung', active: laws?.military, options: ['Berufsheer', 'Söldnerregimenter', 'Landeswehr'] }
              ].map(law => (
                <div key={law.title} className="p-2.5 rounded imperial-card">
                  <div className="font-royal font-semibold text-slate-200 mb-1.5 text-xs truncate">
                    {law.title}
                  </div>
                  <div className="grid grid-cols-3 gap-1 font-sans-ui">
                    {law.options.map(opt => (
                      <span
                        key={opt}
                        title={opt}
                        className={`py-1 px-1 text-center rounded text-[10px] font-medium border truncate ${
                          opt === law.active
                            ? 'bg-amber-500/20 border-amber-400 text-amber-300 font-bold shadow-sm'
                            : 'bg-slate-900/60 border-slate-700/60 text-slate-500'
                        }`}
                      >
                        {opt}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* DYNASTY & COURT */}
        {activeTab === 'dynasty' && (
          <div className="space-y-3">
            <div className="p-3 rounded imperial-card border-amber-500/40">
              <div className="flex items-center gap-3 mb-2.5 min-w-0">
                <div className="w-12 h-14 rounded bg-slate-950 border border-amber-400/50 flex items-center justify-center text-amber-300 font-royal font-bold text-2xl shadow-inner shrink-0">
                  <Crown size={24} />
                </div>
                <div className="min-w-0">
                  <h3 className="font-royal font-bold text-amber-300 text-sm md:text-base leading-tight truncate">
                    {ruler?.name ?? 'Unbekannter Regent'}
                  </h3>
                  <div className="text-[11px] text-slate-300 font-parchment italic mt-0.5 truncate">
                    Haus {ruler?.dynasty ?? '—'} · {ruler?.age ?? '—'} Jahre
                  </div>
                  <div className="text-[10px] text-emerald-400 font-mono font-bold mt-1">
                    Dynastische Legitimität: {ruler?.legitimacy ?? 0}%
                  </div>
                </div>
              </div>

              <div className="text-[11px] text-slate-300 pt-2 border-t border-amber-500/20 font-sans-ui">
                <span className="font-bold text-amber-200 font-royal text-[10px] uppercase block mb-1">
                  Eigenschaften:
                </span>
                {rulerTraits.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {rulerTraits.map(t => (
                      <span
                        key={t}
                        className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/30 text-[10px] font-semibold"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className="text-[10px] text-slate-400 italic">
                    Keine besonderen Eigenschaften verzeichnet.
                  </span>
                )}
              </div>
            </div>

            <div className="p-3 rounded imperial-card space-y-2">
              <span className="font-royal font-bold text-slate-200 block text-xs">
                Thronfolge & Dynastische Verbindungen:
              </span>
              <div className="p-2.5 rounded bg-slate-950/70 border border-amber-500/20 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-royal font-bold text-slate-100 text-xs truncate">
                    {ruler?.dynasty ? `Thronfolger des Hauses ${ruler.dynasty}` : 'Kein bestätigter Thronfolger'}
                  </div>
                  <div className="text-[10px] text-slate-400 font-parchment italic truncate">
                    {ruler?.name
                      ? `Nachfolge unter Regentschaft von ${ruler.name}`
                      : 'Erbfolge derzeit ungeklärt'}
                  </div>
                </div>
                <button
                  type="button"
                  disabled
                  title="Derzeit nicht verfügbar"
                  className="px-2.5 py-1 rounded imperial-btn text-[10px] font-bold shrink-0 opacity-60 cursor-not-allowed"
                >
                  Heirat anbahnen
                </button>
              </div>

              <p className="text-[11px] text-slate-400 font-parchment italic leading-relaxed">
                Dynastische Hochzeiten mit befreundeten Fürstenhäusern sichern dauerhafte Schutzbündnisse und diplomatischen Rückhalt in Reichstagen.
              </p>
            </div>
          </div>
        )}

        {/* DIPLOMACY */}
        {activeTab === 'diplomacy' && (
          <div className="space-y-2.5">
            <span className="text-[10px] text-slate-400 font-royal font-bold uppercase tracking-wider block">
              Europäische Fürstenhöfe
            </span>

            {otherNations.length === 0 ? (
              <div className="p-3 rounded imperial-card text-center text-[11px] text-slate-400 font-parchment italic">
                Keine weiteren Fürstenhöfe verfügbar.
              </div>
            ) : (
              otherNations.map(n => (
                <div key={n.tag} className="p-2.5 rounded imperial-card flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={n.flag || FLAG_FALLBACK_SRC}
                      alt={`Flagge von ${n.name}`}
                      onError={e => {
                        if (e.currentTarget.src !== FLAG_FALLBACK_SRC) {
                          e.currentTarget.src = FLAG_FALLBACK_SRC;
                        }
                      }}
                      className="w-6 h-4 object-cover rounded shadow border border-amber-500/30 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="font-royal font-bold text-slate-100 text-xs truncate">{n.name}</div>
                      <div className="text-[10px] text-slate-400 font-sans-ui truncate">
                        {n.provincesCount} Provinzen · {n.government}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled
                    title="Derzeit nicht verfügbar"
                    className="px-2 py-1 rounded imperial-btn text-[10px] font-bold shrink-0 opacity-60 cursor-not-allowed"
                  >
                    Gesandtschaft
                  </button>
                </div>
              ))
            )}
          </div>
        )}

        {/* MISSIONS */}
        {activeTab === 'missions' && (
          <div className="space-y-2.5">
            <span className="text-[10px] text-slate-400 font-royal font-bold uppercase tracking-wider block">
              Historische Reichsmissionen
            </span>

            {MISSIONS.map(m => (
              <div key={m.title} className="p-3 rounded imperial-card space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-royal font-bold text-amber-300 text-xs truncate min-w-0">{m.title}</div>
                  <span className="font-mono text-xs font-bold text-emerald-400 shrink-0">{m.progress}%</span>
                </div>
                <p className="text-[11px] text-slate-300 font-sans-ui leading-relaxed">{m.desc}</p>
                <div className="text-[10px] text-amber-400 font-semibold font-royal">Belohnung: {m.reward}</div>
                <div className="w-full bg-slate-950 h-1.5 rounded-full overflow-hidden border border-amber-500/30">
                  <div
                    className="bg-gradient-to-r from-amber-500 to-amber-300 h-full"
                    style={{ width: `${m.progress}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
});
