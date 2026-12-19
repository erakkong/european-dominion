import React, { useState, useEffect } from 'react';
import { Nation, DateState, MapMode, User } from '../types';
import {
  Play,
  Pause,
  Save,
  Volume2,
  VolumeX,
  Landmark,
  Users as UsersIcon,
  Award,
  Crown,
  User as UserIcon,
  MapPin
} from 'lucide-react';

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

const MONTH_SHORT = [
  'Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun',
  'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'
];

const MAP_MODES: { id: MapMode; name: string; icon: React.ReactNode }[] = [
  {
    id: 'political',
    name: 'Politisch',
    icon: (
      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      </svg>
    )
  },
  {
    id: 'terrain',
    name: 'Terrain',
    icon: (
      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="m8 3 4 8 5-5 5 15H2L8 3z" />
      </svg>
    )
  },
  {
    id: 'economy',
    name: 'Handel',
    icon: (
      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <circle cx="12" cy="12" r="8" />
        <path d="M12 8v8M9.5 10h5a1.5 1.5 0 0 1 0 3h-5a1.5 1.5 0 0 0 0 3h5" />
      </svg>
    )
  },
  {
    id: 'military',
    name: 'Militär',
    icon: (
      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="m14.5 17.5 5 5M4 4l16 16M19.5 4.5l-5 5M4 20l16-16" />
      </svg>
    )
  },
  {
    id: 'diplomacy',
    name: 'Diplomatie',
    icon: (
      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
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
      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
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
      }).catch((e) => {
        console.warn('Audio playback prevented or missing:', e.message);
        setIsMuted(true);
      });
      setAudioElement(audio);
    } else {
      if (isMuted) {
        audioElement.play().catch((e) => console.warn(e));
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
  const rulerName = playerNation?.ruler?.name || 'Souverän';

  const stabilityColorClass =
    stability >= 60
      ? 'text-[#6ea36a]'
      : stability >= 35
        ? 'text-[#c4a052]'
        : 'text-[#c4544a]';

  const stabilityDotClass =
    stability >= 60
      ? 'bg-[#6ea36a]'
      : stability >= 35
        ? 'bg-[#c4a052]'
        : 'bg-[#c4544a]';

  const safeDay = date?.day ?? 1;
  const safeMonth = date?.month ?? 1;
  const safeYear = date?.year ?? 1618;
  const monthLabel = MONTH_SHORT[Math.min(11, Math.max(0, safeMonth - 1))];
  const dayProgressScale = Math.max(0, Math.min(1, safeDay / 30));

  const isLockedToNation = Boolean(currentUser && currentUser.role !== 'admin');

  return (
    <>
      {/* Continuous flat 40px matte top strip */}
      <header className="px-ribbon fixed top-0 left-0 right-0 h-10 z-40 bg-[#14110f] border-b border-[#4a3c24] flex items-center justify-between gap-2 px-2 sm:px-3 select-none pointer-events-auto">
        {/* Left: Nation Crest + Cinzel Nation Name + Subtle Ruler Subtitle */}
        <button
          type="button"
          onClick={() => {
            if (isLockedToNation) return;
            onOpenNationSelect();
          }}
          className={`flex items-center gap-2 min-w-0 shrink h-full pr-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#c4a052] ${
            isLockedToNation ? 'cursor-default' : 'cursor-pointer hover:bg-[#191512]'
          }`}
          title={isLockedToNation ? `${nationName} — ${rulerName}` : 'Nation wechseln / Reichschronik'}
          aria-label={isLockedToNation ? `Nation: ${nationName}` : 'Nation wechseln oder Reichschronik öffnen'}
        >
          <div className="w-7 h-7 rounded-[2px] overflow-hidden border border-[#6e5932] bg-[#0f0c0a] shrink-0 flex items-center justify-center">
            {playerNation?.flag && !flagError ? (
              <img
                src={playerNation.flag}
                alt={nationName}
                className="w-full h-full object-cover"
                onError={() => setFlagError(true)}
              />
            ) : (
              <Crown size={14} className="text-[#c4a052]" aria-hidden="true" />
            )}
          </div>

          <div className="flex items-baseline gap-2 min-w-0">
            <span className="font-royal text-[13px] font-semibold tracking-wide text-[#e8dec6] truncate max-w-[120px] sm:max-w-[165px] xl:max-w-[210px]">
              {nationName}
            </span>
            <span className="hidden lg:inline font-sans-ui text-[11px] text-[#8a7d66] truncate max-w-[130px] xl:max-w-[180px]">
              {rulerName}
            </span>
          </div>
        </button>

        {/* Center: Unboxed Inline State Metrics separated only by .px-vseam */}
        <div className="flex items-center gap-2.5 sm:gap-3 shrink-0 font-sans-ui tabular-nums">
          {/* Treasury */}
          <div
            className="flex items-center gap-1.5 whitespace-nowrap"
            title="Staatsschatz & monatliche Bilanz"
          >
            <Landmark size={13} className="text-[#b8964e] shrink-0" aria-hidden="true" />
            <span className="text-[12px] font-semibold text-[#e8dec6]">
              ₳ {treasury.toLocaleString('de-DE')}
            </span>
            <span
              className={`text-[11px] font-medium ${
                balance >= 0 ? 'text-[#6ea36a]' : 'text-[#c4544a]'
              }`}
            >
              {balance >= 0 ? '+' : ''}{balance.toLocaleString('de-DE')}
            </span>
          </div>

          <div className="px-vseam hidden sm:block h-4 w-px bg-[#332a1d] shrink-0" aria-hidden="true" />

          {/* Population */}
          <div
            className="hidden sm:flex items-center gap-1.5 whitespace-nowrap"
            title="Bevölkerung"
          >
            <UsersIcon size={13} className="text-[#8a7d66] shrink-0" aria-hidden="true" />
            <span className="text-[12px] font-medium text-[#c2b49a]">
              {populationFormatted}
            </span>
          </div>

          <div className="px-vseam hidden md:block h-4 w-px bg-[#332a1d] shrink-0" aria-hidden="true" />

          {/* Stability */}
          <div
            className="hidden md:flex items-center gap-1.5 whitespace-nowrap"
            title="Innere Stabilität"
          >
            <span className={`w-1.5 h-1.5 rounded-[1px] shrink-0 ${stabilityDotClass}`} aria-hidden="true" />
            <span className={`text-[12px] font-medium ${stabilityColorClass}`}>
              {stability}%
            </span>
          </div>

          <div className="px-vseam hidden lg:block h-4 w-px bg-[#332a1d] shrink-0" aria-hidden="true" />

          {/* Prestige (no hardcoded rank) */}
          <div
            className="hidden lg:flex items-center gap-1.5 whitespace-nowrap"
            title="Prestige"
          >
            <Award size={13} className="text-[#b8964e] shrink-0" aria-hidden="true" />
            <span className="text-[12px] font-medium text-[#e8dec6]">
              {prestige.toLocaleString('de-DE')}
            </span>
          </div>

          <div className="px-vseam hidden xl:block h-4 w-px bg-[#332a1d] shrink-0" aria-hidden="true" />

          {/* Provinces Count */}
          <div
            className="hidden xl:flex items-center gap-1.5 whitespace-nowrap"
            title="Provinzen"
          >
            <MapPin size={13} className="text-[#8a7d66] shrink-0" aria-hidden="true" />
            <span className="text-[12px] font-medium text-[#c2b49a]">
              {provincesCount}
            </span>
          </div>
        </div>

        {/* Right: Fused Chronometer Block + Utility Icons */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Single Fused Chronometer Block */}
          <div className="relative overflow-hidden flex items-center h-7 bg-[#0f0c0a] border border-[#4a3c24] rounded-[2px] shrink-0">
            <span
              className="font-sans-ui tabular-nums text-[12px] font-medium text-[#e8dec6] px-2.5 whitespace-nowrap"
              title="Aktuelles Datum"
            >
              {String(safeDay).padStart(2, '0')}. {monthLabel} {safeYear}
            </span>

            <div className="px-vseam h-4 w-px bg-[#332a1d] shrink-0" aria-hidden="true" />

            <button
              type="button"
              onClick={onTogglePause}
              className={`w-7 h-full flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[#c4a052] ${
                isPaused
                  ? 'bg-[#2a2115] text-[#c4a052]'
                  : 'text-[#c2b49a] hover:bg-[#191512] hover:text-[#e8dec6]'
              }`}
              title={isPaused ? 'Fortsetzen (Leertaste)' : 'Pause (Leertaste)'}
              aria-label={isPaused ? 'Spiel fortsetzen' : 'Spiel pausieren'}
              aria-pressed={isPaused}
            >
              {isPaused ? (
                <Play size={11} className="fill-current" aria-hidden="true" />
              ) : (
                <Pause size={11} className="fill-current" aria-hidden="true" />
              )}
            </button>

            <div className="flex items-center h-full border-l border-[#332a1d]">
              {[1, 2, 3, 4].map((s) => {
                const active = speed === s && !isPaused;
                return (
                  <button
                    type="button"
                    key={s}
                    onClick={() => onSetSpeed(s)}
                    className={`w-6 h-full flex items-center justify-center font-sans-ui tabular-nums text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[#c4a052] ${
                      active
                        ? 'bg-[#261f15] text-[#e8dec6] shadow-[inset_0_2px_0_#c4a052]'
                        : 'text-[#8a7d66] hover:bg-[#191512] hover:text-[#c2b49a]'
                    }`}
                    title={`Tempo ${s}x`}
                    aria-label={`Tempo ${s}x`}
                    aria-pressed={active}
                  >
                    {s}x
                  </button>
                );
              })}
            </div>

            {/* Flat 2px bottom day progress line */}
            <div
              className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#b8964e] origin-left transition-transform duration-150 pointer-events-none"
              style={{ transform: `scaleX(${dayProgressScale})` }}
              aria-hidden="true"
            />
          </div>

          {/* Utility Icon Buttons separated by .px-vseam */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onOpenSaveLoad}
              className="w-7 h-7 rounded-[2px] bg-[#191512] border border-[#4a3c24] text-[#c2b49a] hover:bg-[#201b17] hover:border-[#6e5932] hover:text-[#e8dec6] flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#c4a052]"
              title="Speichern / Laden"
              aria-label="Speichern oder laden"
            >
              <Save size={13} aria-hidden="true" />
            </button>

            <div className="px-vseam h-4 w-px bg-[#332a1d] shrink-0" aria-hidden="true" />

            {audioControl ? (
              <div className="shrink-0 flex items-center">{audioControl}</div>
            ) : (
              <button
                type="button"
                onClick={toggleAudio}
                className={`w-7 h-7 rounded-[2px] bg-[#191512] border border-[#4a3c24] hover:bg-[#201b17] hover:border-[#6e5932] flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#c4a052] ${
                  isMuted ? 'text-[#8a7d66] hover:text-[#c2b49a]' : 'text-[#c4a052]'
                }`}
                title={isMuted ? 'Musik aktivieren' : 'Musik stummschalten'}
                aria-label={isMuted ? 'Musik aktivieren' : 'Musik stummschalten'}
                aria-pressed={!isMuted}
              >
                {isMuted ? (
                  <VolumeX size={13} aria-hidden="true" />
                ) : (
                  <Volume2 size={13} aria-hidden="true" />
                )}
              </button>
            )}

            <div className="px-vseam h-4 w-px bg-[#332a1d] shrink-0" aria-hidden="true" />

            <button
              type="button"
              onClick={onOpenAuth}
              className="h-7 px-2 rounded-[2px] bg-[#191512] border border-[#4a3c24] text-[#c2b49a] hover:bg-[#201b17] hover:border-[#6e5932] hover:text-[#e8dec6] flex items-center gap-1.5 font-sans-ui text-[11px] font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#c4a052]"
              title={
                currentUser
                  ? `Angemeldet als ${currentUser.username} (${currentUser.role})`
                  : 'Anmelden'
              }
              aria-label={currentUser ? `Konto: ${currentUser.username}` : 'Anmelden'}
            >
              {currentUser?.role === 'admin' ? (
                <Crown size={12} className="text-[#c4a052] shrink-0" aria-hidden="true" />
              ) : (
                <UserIcon size={12} className="text-[#b8964e] shrink-0" aria-hidden="true" />
              )}
              <span className="hidden sm:inline truncate max-w-[96px]">
                {currentUser ? currentUser.username : 'Anmelden'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Bottom-Right Map Mode Switcher (6 crisp 30×30px beveled icon buttons) */}
      <nav
        aria-label="Kartenmodi"
        className="fixed bottom-11 right-3 z-30 flex items-center gap-0.5 p-0.5 bg-[#14110f] border border-[#4a3c24] rounded-[2px] select-none pointer-events-auto"
      >
        {MAP_MODES.map((m) => {
          const isActive = mapMode === m.id;
          return (
            <button
              type="button"
              key={m.id}
              onClick={() => onSetMapMode(m.id)}
              className={`w-[30px] h-[30px] rounded-[2px] flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#c4a052] ${
                isActive
                  ? 'bg-[#261f15] text-[#e8dec6] border border-[#6e5932] shadow-[inset_0_2px_0_#c4a052]'
                  : 'bg-[#191512] text-[#8a7d66] border border-transparent hover:bg-[#201b17] hover:text-[#c2b49a] hover:border-[#4a3c24]'
              }`}
              title={`Kartenmodus: ${m.name}`}
              aria-label={`Kartenmodus: ${m.name}`}
              aria-pressed={isActive}
            >
              {m.icon}
            </button>
          );
        })}
      </nav>
    </>
  );
};
