import React, { useState, useEffect } from 'react';
import { Nation, DateState, MapMode, User } from '../types';
import { Play, Pause, Save, Volume2, VolumeX, Shield, Landmark, Users as UsersIcon, Award, Crown, User as UserIcon } from 'lucide-react';

interface TopBarProps {
  playerNation: Nation | null;
  date: DateState;
  isPaused: boolean;
  speed: number;
  mapMode: MapMode;
  onSetMapMode: (mode: MapMode) => void;
  onTogglePause: () => void;
  onSetSpeed: (speed: number) => void;
  onOpenSaveLoad: () => void;
  onOpenNationSelect: () => void;
  currentUser: User | null;
  onOpenAuth: () => void;
  audioControl?: React.ReactNode;
}

const MONTH_NAMES = [
  'JANUAR', 'FEBRUAR', 'MÄRZ', 'APRIL', 'MAI', 'JUNI',
  'JULI', 'AUGUST', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DEZEMBER'
];

const MAP_MODES: { id: MapMode; name: string; icon: React.ReactNode }[] = [
  {
    id: 'political',
    name: 'Politisch',
    icon: (
      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      </svg>
    )
  },
  {
    id: 'terrain',
    name: 'Terrain',
    icon: (
      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="m8 3 4 8 5-5 5 15H2L8 3z" />
      </svg>
    )
  },
  {
    id: 'economy',
    name: 'Handel',
    icon: (
      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <circle cx="12" cy="12" r="8" />
        <path d="M12 8v8M9.5 10h5a1.5 1.5 0 0 1 0 3h-5a1.5 1.5 0 0 0 0 3h5" />
      </svg>
    )
  },
  {
    id: 'military',
    name: 'Militär',
    icon: (
      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="m14.5 17.5 5 5M4 4l16 16M19.5 4.5l-5 5M4 20l16-16" />
      </svg>
    )
  },
  {
    id: 'diplomacy',
    name: 'Diplomatie',
    icon: (
      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14 2 14 8 20 8" />
        <line x1="16" y1="13" x2="8" y2="13" />
        <line x1="16" y1="17" x2="8" y2="17" />
      </svg>
    )
  },
  {
    id: 'infrastructure',
    name: 'Infrastruktur',
    icon: (
      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <circle cx="12" cy="5" r="3" />
        <line x1="12" y1="22" x2="12" y2="8" />
        <path d="M5 12H2a10 10 0 0 0 20 0h-3" />
      </svg>
    )
  }
];

export const TopBar: React.FC<TopBarProps> = ({
  playerNation,
  date,
  isPaused,
  speed,
  mapMode,
  onSetMapMode,
  onTogglePause,
  onSetSpeed,
  onOpenSaveLoad,
  onOpenNationSelect,
  currentUser,
  onOpenAuth,
  audioControl
}) => {
  const [isMuted, setIsMuted] = useState(true);
  const [audioElement, setAudioElement] = useState<HTMLAudioElement | null>(null);
  const [flagError, setFlagError] = useState(false);

  useEffect(() => {
    setFlagError(false);
  }, [playerNation?.flag]);

  useEffect(() => {
    return () => {
      if (audioElement) {
        audioElement.pause();
        audioElement.src = '';
      }
    };
  }, [audioElement]);

  const toggleAudio = () => {
    if (!audioElement) {
      const audio = new Audio('/assets/audio/High%20Elves%20Theme.ogg');
      audio.loop = true;
      audio.volume = 0.35;
      audio.play().then(() => {
        setIsMuted(false);
      }).catch(e => {
        console.warn('Audio playback prevented or missing:', e.message);
        setIsMuted(true);
      });
      setAudioElement(audio);
    } else {
      if (isMuted) {
        audioElement.play().catch(e => console.warn(e));
        setIsMuted(false);
      } else {
        audioElement.pause();
        setIsMuted(true);
      }
    }
  };

  const provincesCount = playerNation?.provincesCount ?? 180;
  const populationValue = provincesCount * 95000;
  const populationFormatted = playerNation?.provincesCount === 0
    ? '0'
    : populationValue >= 1000000
      ? `${(populationValue / 1000000).toFixed(1)} Mio.`
      : populationValue.toLocaleString('de-DE');

  const stability = playerNation?.stability ?? 85;
  const treasury = Math.round(playerNation?.treasury ?? 25000);
  const balance = Math.round(playerNation?.balance ?? 42);
  const prestige = playerNation?.prestige ?? 350;
  const nationName = playerNation?.name || 'Königreich';
  const rulerName = playerNation?.ruler?.name || 'Souverän von Gottes Gnaden';
  const government = playerNation?.government || 'Absolute Monarchie';

  const safeDay = date?.day ?? 1;
  const safeMonth = date?.month ?? 1;
  const safeYear = date?.year ?? 1618;
  const monthLabel = MONTH_NAMES[Math.min(11, Math.max(0, safeMonth - 1))];
  const dayProgressScale = Math.max(0, Math.min(1, safeDay / 30));

  return (
    <>
      {/* 1. Unified Top Imperial Command Bar (Victoria 3 Architectural Gilded Ribbon) */}
      <header className="fixed top-0 left-0 right-0 h-12 z-40 imperial-ribbon flex items-center justify-between gap-2 px-2.5 md:px-4 xl:px-5 select-none pointer-events-auto">
        {/* Left Anchor: Shield-Framed Coat of Arms & Ruler Plate */}
        <div className="flex items-center gap-2 xl:gap-3 min-w-0 shrink">
          <button
            type="button"
            onClick={() => {
              if (currentUser && currentUser.role !== 'admin') {
                alert(`Als Herrscher bist du an die Nation "${nationName}" gebunden.`);
                return;
              }
              onOpenNationSelect();
            }}
            className="relative z-10 flex items-center gap-2 px-2.5 py-1 -mb-2.5 rounded-b-md bg-gradient-to-b from-[#182338] to-[#0c1220] border-x border-b border-[#9a7b2c] shadow-2xl transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-amber-400/70 group min-w-0"
            title={currentUser && currentUser.role !== 'admin' ? `Souverän: ${nationName}` : 'Nation wechseln / Reichschronik'}
            aria-label={currentUser && currentUser.role !== 'admin' ? `Souverän: ${nationName}` : 'Nation wechseln oder Reichschronik öffnen'}
          >
            {/* Ornate Coat of Arms Shield Container */}
            <div className="relative w-8 h-8 rounded-sm overflow-hidden border border-[#d4af37] shadow-md shrink-0 bg-[#080d16]">
              {playerNation?.flag && !flagError ? (
                <img
                  src={playerNation.flag}
                  alt={nationName}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                  onError={() => setFlagError(true)}
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-amber-400">
                  <Crown size={16} aria-hidden="true" />
                </div>
              )}
              <div className="absolute inset-0 pointer-events-none ring-1 ring-inset ring-amber-400/40" />
            </div>

            <div className="flex flex-col text-left leading-tight pr-0.5 min-w-0">
              <span className="font-royal font-bold text-amber-200 text-xs xl:text-sm tracking-wider flex items-center gap-1 group-hover:text-amber-100 min-w-0">
                <span className="truncate max-w-[100px] sm:max-w-[130px] lg:max-w-[155px] xl:max-w-[200px]">
                  {nationName}
                </span>
                <Crown size={12} className="text-amber-400 shrink-0" aria-hidden="true" />
              </span>
              <span className="text-[10px] text-slate-300 font-parchment italic truncate max-w-[115px] sm:max-w-[140px] lg:max-w-[160px] xl:max-w-[200px]">
                {rulerName}
              </span>
            </div>
          </button>

          {/* Legitimacy & Government Metallic Pills */}
          <div className="hidden lg:flex items-center gap-1.5 xl:gap-2 text-xs min-w-0 shrink">
            <div
              className="flex items-center gap-1.5 px-2 py-1 rounded bg-[#0a101a] border border-[#252f45] text-emerald-400 font-mono text-[11px] shadow-inner shrink-0 whitespace-nowrap"
              title="Reichsstabilität & Innere Ordnung"
            >
              <Shield size={12} className="text-emerald-400 shrink-0" aria-hidden="true" />
              <span className="tabular-nums font-semibold">{stability}%</span>
            </div>
            <span
              className="hidden xl:inline-block px-2.5 py-1 rounded bg-[#0a101a] border border-[#252f45] text-slate-300 text-[10px] font-royal uppercase tracking-widest shadow-inner truncate max-w-[160px] whitespace-nowrap"
              title={`Regierungsform: ${government}`}
            >
              {government}
            </span>
          </div>
        </div>

        {/* Center Cluster: Core State Ledger (Recessed Slots with Brass Dividers) */}
        <div className="flex items-center gap-1.5 md:gap-2 xl:gap-3 shrink-0">
          {/* Treasury Slot */}
          <div
            className="imperial-recessed-slot flex items-center gap-1.5 xl:gap-2 px-2 xl:px-3 py-1 rounded whitespace-nowrap"
            title="Kaiserlicher Staatsschatz (Goldtaler) & Monatliche Bilanz"
          >
            <Landmark size={14} className="text-amber-400 shrink-0" aria-hidden="true" />
            <div className="flex flex-col leading-none text-left">
              <span className="font-sans-ui tabular-nums font-bold text-amber-200 text-xs xl:text-sm">
                {treasury.toLocaleString('de-DE')} ₳
              </span>
              <span className={`text-[9px] tabular-nums font-semibold mt-0.5 ${balance >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {balance >= 0 ? '+' : ''}{balance.toLocaleString('de-DE')}/M
              </span>
            </div>
          </div>

          <div className="brass-divider hidden sm:block shrink-0" />

          {/* Population Slot */}
          <div
            className="imperial-recessed-slot hidden sm:flex items-center gap-1.5 xl:gap-2 px-2 xl:px-3 py-1 rounded whitespace-nowrap"
            title="Reichsbevölkerung & Provinzenanzahl"
          >
            <UsersIcon size={14} className="text-sky-400 shrink-0" aria-hidden="true" />
            <div className="flex flex-col leading-none text-left">
              <span className="font-sans-ui tabular-nums font-bold text-slate-100 text-xs xl:text-sm">
                {populationFormatted}
              </span>
              <span className="text-[9px] tabular-nums text-slate-400 font-sans-ui mt-0.5">
                {provincesCount} Prov.
              </span>
            </div>
          </div>

          <div className="brass-divider hidden md:block shrink-0" />

          {/* Prestige / Rank Slot */}
          <div
            className="imperial-recessed-slot hidden md:flex items-center gap-1.5 xl:gap-2 px-2 xl:px-3 py-1 rounded whitespace-nowrap"
            title="Europäischer Großmacht-Rang & Dynastisches Ansehen"
          >
            <Award size={14} className="text-amber-400 shrink-0" aria-hidden="true" />
            <div className="flex flex-col leading-none text-left">
              <span className="font-sans-ui tabular-nums font-bold text-amber-200 text-xs xl:text-sm">
                #4 • {prestige.toLocaleString('de-DE')}
              </span>
              <span className="text-[9px] text-amber-300/80 font-royal tracking-wider mt-0.5">
                Großmacht
              </span>
            </div>
          </div>
        </div>

        {/* Right Anchor: Chronometer, Speed Controls & Actions */}
        <div className="flex items-center gap-1.5 xl:gap-2 shrink-0">
          {/* Chronometer Date Plate with Day Progress Bar */}
          <div
            className="relative overflow-hidden flex flex-col justify-center px-2 xl:px-3 py-1 rounded bg-[#090e18] border border-[#9a7b2c]/60 shadow-inner whitespace-nowrap"
            title="Aktuelles Reichsdatum"
          >
            <span className="font-royal tabular-nums font-bold text-amber-200 text-[11px] xl:text-xs tracking-wider">
              {String(safeDay).padStart(2, '0')}. {monthLabel} {safeYear}
            </span>
            <div
              className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-amber-500 to-amber-300 origin-left transition-transform duration-150"
              style={{ transform: `scaleX(${dayProgressScale})` }}
            />
          </div>

          {/* Mechanical Speed Pips */}
          <div className="flex items-center rounded bg-[#090e18] border border-[#9a7b2c]/40 overflow-hidden shadow-inner p-0.5 shrink-0">
            <button
              type="button"
              onClick={onTogglePause}
              className={`p-1.5 rounded-sm transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-amber-400/70 ${
                isPaused
                  ? 'bg-amber-500 text-slate-950 font-bold'
                  : 'text-amber-300 hover:bg-[#1a2336]'
              }`}
              title={isPaused ? 'Fortsetzen (Leertaste)' : 'Pause (Leertaste)'}
              aria-label={isPaused ? 'Spiel fortsetzen' : 'Spiel pausieren'}
              aria-pressed={isPaused}
            >
              {isPaused ? <Play size={12} className="fill-current" aria-hidden="true" /> : <Pause size={12} className="fill-current" aria-hidden="true" />}
            </button>
            {[1, 2, 3, 4].map((s) => (
              <button
                type="button"
                key={s}
                onClick={() => onSetSpeed(s)}
                className={`px-1.5 xl:px-2 py-1 text-[11px] font-sans-ui tabular-nums font-bold rounded-sm transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-amber-400/70 ${
                  speed === s && !isPaused
                    ? 'bg-gradient-to-b from-[#f3d576] to-[#d4af37] text-slate-950 shadow'
                    : 'text-slate-300 hover:text-amber-200 hover:bg-[#161f30]'
                }`}
                title={`Tempo ${s}x`}
                aria-label={`Tempo ${s}x`}
                aria-pressed={speed === s && !isPaused}
              >
                {s}x
              </button>
            ))}
          </div>

          {/* User Account / Admin Badge */}
          <button
            type="button"
            onClick={onOpenAuth}
            className={`flex items-center gap-1.5 px-2 xl:px-2.5 py-1 rounded text-xs font-royal transition border shadow whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-amber-400/70 ${
              currentUser?.role === 'admin'
                ? 'bg-gradient-to-r from-amber-600/30 to-amber-500/20 text-amber-300 border-amber-400/60 hover:border-amber-300'
                : currentUser
                ? 'bg-gradient-to-r from-blue-600/30 to-blue-500/20 text-blue-200 border-blue-400/60 hover:border-blue-300'
                : 'bg-amber-500/15 text-amber-200 border-amber-400/60 hover:bg-amber-500/25 hover:border-amber-300'
            }`}
            title={currentUser ? `Angemeldet als ${currentUser.username} (${currentUser.role})` : 'Herrscher anmelden'}
            aria-label={currentUser ? `Konto: ${currentUser.username}` : 'Herrscher anmelden'}
          >
            {currentUser?.role === 'admin' ? (
              <>
                <Crown size={13} className="text-amber-400 shrink-0" aria-hidden="true" />
                <span className="font-bold text-[11px] truncate max-w-[90px] xl:max-w-[140px]">
                  <span className="hidden xl:inline">Admin: </span>
                  {currentUser.username}
                </span>
              </>
            ) : currentUser ? (
              <>
                <UserIcon size={13} className="text-blue-400 shrink-0" aria-hidden="true" />
                <span className="font-semibold text-[11px] truncate max-w-[85px] xl:max-w-[120px]">{currentUser.username}</span>
              </>
            ) : (
              <>
                <UserIcon size={13} className="text-amber-400 shrink-0" aria-hidden="true" />
                <span className="font-bold text-[11px] hidden sm:inline">Anmelden</span>
              </>
            )}
          </button>

          {/* Save / Load Button */}
          <button
            type="button"
            onClick={onOpenSaveLoad}
            className="p-1.5 rounded bg-[#0a101a] hover:bg-[#162032] text-amber-300 border border-[#9a7b2c]/50 hover:border-amber-400 transition shadow shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-amber-400/70"
            title="Reichschronik speichern oder laden"
            aria-label="Reichschronik speichern oder laden"
          >
            <Save size={13} aria-hidden="true" />
          </button>

          {/* Audio Control Slot (Wave 2 popover) or Fallback Legacy Toggle */}
          {audioControl ? (
            <div className="shrink-0 flex items-center">{audioControl}</div>
          ) : (
            <button
              type="button"
              onClick={toggleAudio}
              className="p-1.5 rounded bg-[#0a101a] hover:bg-[#162032] text-slate-300 hover:text-amber-300 border border-[#252f45] hover:border-[#9a7b2c]/50 transition shadow shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-amber-400/70"
              title={isMuted ? 'Hofmusik aktivieren' : 'Hofmusik stummschalten'}
              aria-label={isMuted ? 'Hofmusik aktivieren' : 'Hofmusik stummschalten'}
              aria-pressed={!isMuted}
            >
              {isMuted ? <VolumeX size={13} aria-hidden="true" /> : <Volume2 size={13} className="text-amber-400" aria-hidden="true" />}
            </button>
          )}
        </div>
      </header>

      {/* 2. Tactical Map-Mode Dock (Brass-Trimmed Tab Strip Docked Seamlessly Beneath Top Bar) */}
      <nav
        aria-label="Kartenmodi"
        className="fixed top-12 left-1/2 -translate-x-1/2 z-30 flex items-center gap-0.5 md:gap-1 px-1.5 md:px-2 py-0.5 max-w-[calc(100vw-1rem)] overflow-x-auto rounded-b-lg bg-[#0e1422] border-x border-b border-[#9a7b2c]/70 shadow-xl select-none pointer-events-auto"
      >
        <div className="hidden sm:flex items-center gap-1 pl-1 pr-2 border-r border-[#9a7b2c]/40 text-amber-400 text-xs font-royal font-bold shrink-0">
          <span className="text-[10px] uppercase tracking-wider text-amber-300">Karte</span>
        </div>

        {MAP_MODES.map((m) => {
          const isActive = mapMode === m.id;
          return (
            <button
              type="button"
              key={m.id}
              onClick={() => onSetMapMode(m.id)}
              className={`flex items-center gap-1.5 px-2 md:px-2.5 py-1 rounded text-xs font-royal whitespace-nowrap shrink-0 transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-amber-400/70 ${
                isActive
                  ? 'bg-gradient-to-b from-[#f3d576] to-[#d4af37] text-slate-950 font-bold shadow-md shadow-amber-500/20'
                  : 'text-slate-300 hover:text-amber-200 hover:bg-[#1a2336]'
              }`}
              title={`Kartenmodus: ${m.name}`}
              aria-label={`Kartenmodus: ${m.name}`}
              aria-pressed={isActive}
            >
              <span className={isActive ? 'text-slate-950' : 'text-amber-400/80'}>{m.icon}</span>
              <span className="hidden md:inline text-[11px] tracking-wide">{m.name}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
};
