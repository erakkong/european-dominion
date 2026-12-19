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
  { id: 'politics', name: 'Gesetze', icon: <Scale size={11} className="shrink-0" /> },
  { id: 'dynasty', name: 'Dynastie', icon: <Crown size={11} className="shrink-0" /> },
  { id: 'diplomacy', name: 'Diplomatie', icon: <HeartHandshake size={11} className="shrink-0" /> },
  { id: 'missions', name: 'Ziele', icon: <ScrollText size={11} className="shrink-0" /> }
];

const MISSIONS: ReadonlyArray<{
  title: string;
  desc: string;
  reward: string;
  progress: number;
}> = [
  {
    title: 'Konsolidierung des Kernreiches',
    desc: 'Grenzen sichern und Residenzstadt ausbauen.',
    reward: '+50 Prestige, +15% Steuern',
    progress: 80
  },
  {
    title: 'Herrschaft über die Fluss- & Seezölle',
    desc: 'Strategische Wasserwege kontrollieren, Seehäfen ausbauen.',
    reward: '+25% Handelsvolumen',
    progress: 50
  },
  {
    title: 'Die Kaiserkrone Europas',
    desc: 'Großmachtstatus durch Bündnisse und Stärke erlangen.',
    reward: 'Kaiserliche Hegemonie',
    progress: 30
  }
];

const FLAG_FALLBACK_SRC =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='16' viewBox='0 0 24 16'%3E%3Crect width='24' height='16' fill='%23191512'/%3E%3Cpath d='M0 8h24M12 0v16' stroke='%23c4a052' stroke-width='1.5' stroke-opacity='0.6'/%3E%3C/svg%3E";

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
  const legitimacy = ruler?.legitimacy ?? 0;

  return (
    <aside
      aria-label="Staatsrat"
      className="px-panel fixed top-12 left-2 bottom-10 w-[320px] sm:w-[340px] max-w-[calc(100vw-1rem)] z-40 bg-[#14110f] border border-[#6e5932] rounded-[2px] flex flex-col overflow-hidden animate-slide-in-left select-none font-sans-ui text-[#e8dec6]"
    >
      {/* Header */}
      <div className="px-header h-10 shrink-0 bg-[#191512] border-b border-[#6e5932]/60 px-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Crown size={14} className="text-[#c4a052] shrink-0" />
          <div className="min-w-0">
            <h2 className="font-royal font-semibold text-[#e8dec6] text-[13px] leading-none truncate">
              Staatsrat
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
        {/* POLITICS & LAWS */}
        {activeTab === 'politics' && (
          <div>
            <div className="px-3 py-2 bg-[#0f0c0a]/60 border-b border-[#6e5932]/30 flex items-center justify-between gap-2">
              <span className="text-[10px] uppercase tracking-[0.06em] text-[#8a7d66]">
                Staatsform
              </span>
              <span className="text-[11px] font-medium text-[#e8dec6] truncate">
                {playerNation.government}
              </span>
            </div>

            <div className="px-3 py-1.5 bg-[#0f0c0a] border-b border-[#6e5932]/35 flex items-center justify-between gap-2">
              <span className="text-[9px] uppercase tracking-[0.08em] text-[#8a7d66]">
                Grundgesetz
              </span>
              <span className="text-[9px] uppercase tracking-[0.08em] text-[#8a7d66]">
                Ansicht
              </span>
            </div>

            <div className="divide-y divide-[#6e5932]/25">
              {[
                { title: 'Fürstliche Macht', active: laws?.power, options: ['Absolutismus', 'Ständeversammlung', 'Konstitutionell'] },
                { title: 'Wirtschaftsordnung', active: laws?.economy, options: ['Merkantilismus', 'Freihandel', 'Protektionismus'] },
                { title: 'Gesellschaftsordnung', active: laws?.society, options: ['Adelsprivilegien', 'Bürgerrechte', 'Zunftordnung'] },
                { title: 'Wehrverfassung', active: laws?.military, options: ['Berufsheer', 'Söldnerregimenter', 'Landeswehr'] }
              ].map(law => (
                <div key={law.title} className="px-3 py-2.5">
                  <div className="text-[11px] font-medium text-[#c2b49a] mb-1.5 truncate">
                    {law.title}
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {law.options.map(opt => {
                      const isActive = opt === law.active;
                      return (
                        <span
                          key={opt}
                          title={opt}
                          className={`py-1 px-1 text-center rounded-[2px] text-[10px] border truncate cursor-default ${
                            isActive
                              ? 'bg-[#2a2318] border-[#c4a052] text-[#e8dec6] font-medium'
                              : 'bg-[#0f0c0a] border-[#6e5932]/25 text-[#8a7d66]'
                          }`}
                        >
                          {opt}
                        </span>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* DYNASTY & COURT */}
        {activeTab === 'dynasty' && (
          <div>
            <div className="px-3 py-3 flex items-center gap-3 border-b border-[#6e5932]/30">
              <div className="w-10 h-10 rounded-[2px] bg-[#0f0c0a] border border-[#6e5932]/60 flex items-center justify-center text-[#c4a052] shrink-0 overflow-hidden">
                {playerNation.flag ? (
                  <img
                    src={playerNation.flag}
                    alt={`Flagge von ${playerNation.name}`}
                    onError={e => {
                      e.currentTarget.style.display = 'none';
                    }}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Crown size={18} />
                )}
              </div>
              <div className="min-w-0">
                <h3 className="font-royal font-semibold text-[#e8dec6] text-[14px] leading-tight truncate">
                  {ruler?.name ?? 'Unbekannter Regent'}
                </h3>
                <div className="text-[10px] text-[#8a7d66] mt-0.5 truncate">
                  Haus {ruler?.dynasty ?? '—'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 divide-x divide-[#6e5932]/30 border-b border-[#6e5932]/30 bg-[#0f0c0a]">
              <div className="px-3 py-2 flex items-center justify-between gap-2">
                <span className="text-[9px] uppercase tracking-[0.06em] text-[#8a7d66]">Alter</span>
                <span className="text-[11px] font-medium text-[#e8dec6] tabular-nums">
                  {ruler?.age ?? '—'}
                </span>
              </div>
              <div className="px-3 py-2 flex items-center justify-between gap-2">
                <span className="text-[9px] uppercase tracking-[0.06em] text-[#8a7d66]">Legitimität</span>
                <span
                  className={`text-[11px] font-medium tabular-nums ${
                    legitimacy >= 75 ? 'text-[#6ea36a]' : 'text-[#c9a456]'
                  }`}
                >
                  {legitimacy}%
                </span>
              </div>
            </div>

            <div className="px-3 py-2.5 border-b border-[#6e5932]/30">
              <span className="text-[9px] uppercase tracking-[0.08em] text-[#8a7d66] block mb-1.5">
                Eigenschaften
              </span>
              {rulerTraits.length > 0 ? (
                <div className="flex flex-wrap gap-1">
                  {rulerTraits.map(t => (
                    <span
                      key={t}
                      className="px-1.5 py-0.5 rounded-[2px] bg-[#191512] text-[#c2b49a] border border-[#6e5932]/40 text-[10px]"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              ) : (
                <span className="text-[10px] text-[#8a7d66]">Keine verzeichnet.</span>
              )}
            </div>

            <div className="px-3 py-2.5">
              <span className="text-[9px] uppercase tracking-[0.08em] text-[#8a7d66] block mb-1.5">
                Thronfolge
              </span>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-[#e8dec6] truncate">
                    {ruler?.dynasty ? `Thronfolger (${ruler.dynasty})` : 'Kein Thronfolger'}
                  </div>
                  <div className="text-[10px] text-[#8a7d66] truncate">
                    {ruler?.name ? `Unter ${ruler.name}` : 'Erbfolge ungeklärt'}
                  </div>
                </div>
                <button
                  type="button"
                  disabled
                  title="Derzeit nicht verfügbar"
                  className="px-2 py-1 rounded-[2px] bg-[#191512] border border-[#6e5932]/35 text-[#8a7d66] text-[10px] shrink-0 opacity-60 cursor-not-allowed"
                >
                  Heirat anbahnen
                </button>
              </div>
            </div>
          </div>
        )}

        {/* DIPLOMACY */}
        {activeTab === 'diplomacy' && (
          <div>
            <div className="px-3 py-1.5 bg-[#0f0c0a] border-b border-[#6e5932]/35 grid grid-cols-[1fr_auto_auto] gap-2 text-[9px] uppercase tracking-[0.08em] text-[#8a7d66]">
              <span>Reich</span>
              <span className="text-right">Prov.</span>
              <span className="w-[74px] text-right">Aktion</span>
            </div>

            {otherNations.length === 0 ? (
              <div className="px-3 py-6 text-center text-[11px] text-[#8a7d66]">
                Keine weiteren Fürstenhöfe verfügbar.
              </div>
            ) : (
              <div className="divide-y divide-[#6e5932]/25">
                {otherNations.map(n => (
                  <div
                    key={n.tag}
                    className="px-row px-3 py-2 grid grid-cols-[1fr_auto_auto] items-center gap-2 hover:bg-[#1f1a15] transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={n.flag || FLAG_FALLBACK_SRC}
                        alt={`Flagge von ${n.name}`}
                        onError={e => {
                          if (e.currentTarget.src !== FLAG_FALLBACK_SRC) {
                            e.currentTarget.src = FLAG_FALLBACK_SRC;
                          }
                        }}
                        className="w-5 h-3.5 object-cover rounded-[1px] border border-[#6e5932]/50 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-[#e8dec6] truncate leading-tight">
                          {n.name}
                        </div>
                        <div className="text-[10px] text-[#8a7d66] truncate leading-tight">
                          {n.ruler?.name ?? n.government}
                        </div>
                      </div>
                    </div>

                    <span className="text-[11px] text-[#c2b49a] tabular-nums text-right">
                      {n.provincesCount}
                    </span>

                    <button
                      type="button"
                      disabled
                      title="Derzeit nicht verfügbar"
                      className="w-[74px] py-0.5 px-1.5 rounded-[2px] bg-[#191512] border border-[#6e5932]/30 text-[#8a7d66] text-[9px] uppercase tracking-[0.04em] text-center opacity-60 cursor-not-allowed shrink-0"
                    >
                      Gesandter
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* MISSIONS */}
        {activeTab === 'missions' && (
          <div>
            <div className="px-3 py-1.5 bg-[#0f0c0a] border-b border-[#6e5932]/35 flex items-center justify-between text-[9px] uppercase tracking-[0.08em] text-[#8a7d66]">
              <span>Reichsmission</span>
              <span>Fortschritt</span>
            </div>

            <div className="divide-y divide-[#6e5932]/25">
              {MISSIONS.map(m => (
                <div key={m.title} className="px-3 py-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[#e8dec6] truncate min-w-0">
                      {m.title}
                    </span>
                    <span className="text-[11px] font-medium text-[#c4a052] tabular-nums shrink-0">
                      {m.progress}%
                    </span>
                  </div>
                  <div className="text-[10px] text-[#8a7d66] leading-snug">{m.desc}</div>
                  <div className="text-[10px] text-[#c2b49a]">
                    Ertrag: <span className="text-[#6ea36a]">{m.reward}</span>
                  </div>
                  <div className="px-bar w-full h-1 bg-[#0f0c0a] border border-[#6e5932]/30 rounded-none overflow-hidden">
                    <div
                      className="h-full bg-[#c4a052]"
                      style={{ width: `${m.progress}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
});
