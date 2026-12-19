import React, { useEffect, useRef, useState } from 'react';
import {
  Music,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
  Bell,
} from 'lucide-react';

export interface AudioControlProps {
  muted: boolean;
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  musicPlaying: boolean;
  currentTrackTitle: string;
  onToggleMute: () => void;
  onSetMasterVolume: (v: number) => void;
  onSetMusicVolume: (v: number) => void;
  onSetSfxVolume: (v: number) => void;
  onToggleMusic: () => void;
  onNextTrack: () => void;
  onPrevTrack: () => void;
  onTestSfx?: () => void;
}

const SLIDER_STYLES = `
.imperial-range {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 4px;
  border-radius: 9999px;
  outline: none;
  cursor: pointer;
}
.imperial-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 13px;
  height: 13px;
  border-radius: 9999px;
  background: linear-gradient(180deg, #f6d860 0%, #c69a28 100%);
  border: 1px solid #fef08a;
  box-shadow: 0 0 8px rgba(212, 175, 55, 0.55), 0 1px 3px rgba(0, 0, 0, 0.75);
  cursor: pointer;
  transition: transform 140ms ease, box-shadow 140ms ease;
}
.imperial-range:hover::-webkit-slider-thumb,
.imperial-range:focus-visible::-webkit-slider-thumb {
  transform: scale(1.16);
  box-shadow: 0 0 12px rgba(246, 216, 96, 0.8), 0 1px 4px rgba(0, 0, 0, 0.85);
}
.imperial-range:disabled::-webkit-slider-thumb {
  background: #475569;
  border-color: #64748b;
  box-shadow: none;
  cursor: not-allowed;
}
.imperial-range::-moz-range-thumb {
  width: 13px;
  height: 13px;
  border-radius: 9999px;
  background: linear-gradient(180deg, #f6d860 0%, #c69a28 100%);
  border: 1px solid #fef08a;
  box-shadow: 0 0 8px rgba(212, 175, 55, 0.55), 0 1px 3px rgba(0, 0, 0, 0.75);
  cursor: pointer;
  transition: transform 140ms ease, box-shadow 140ms ease;
}
.imperial-range:disabled::-moz-range-thumb {
  background: #475569;
  border-color: #64748b;
  box-shadow: none;
  cursor: not-allowed;
}
`;

function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function getSliderBackground(percent: number, disabled: boolean): string {
  const fill = disabled
    ? 'rgba(100, 116, 139, 0.65)'
    : 'linear-gradient(90deg, #9a7b2c 0%, #d4af37 70%, #f6d860 100%)';
  return `${fill} 0% / ${percent}% 100% no-repeat, rgba(255, 255, 255, 0.1)`;
}

interface VolumeSliderProps {
  id: string;
  label: string;
  value: number;
  muted: boolean;
  onChange: (v: number) => void;
}

const VolumeSlider: React.FC<VolumeSliderProps> = ({
  id,
  label,
  value,
  muted,
  onChange,
}) => {
  const normalized = clamp01(value);
  const percent = Math.round(normalized * 100);
  const effectivePercent = muted ? 0 : percent;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between text-[11px]">
        <label
          htmlFor={id}
          className="font-royal tracking-wider uppercase text-slate-300/90"
        >
          {label}
        </label>
        <span
          className={`tabular-nums font-sans-ui font-medium ${
            muted ? 'text-slate-500' : 'text-[#f3d576]'
          }`}
        >
          {percent}%
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={0}
        max={100}
        step={1}
        value={percent}
        disabled={muted}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        className="imperial-range"
        style={{ background: getSliderBackground(effectivePercent, muted) }}
        aria-label={`${label} Lautstärke`}
      />
    </div>
  );
};

export const AudioControlPopover: React.FC<AudioControlProps> = ({
  muted,
  masterVolume,
  musicVolume,
  sfxVolume,
  musicPlaying,
  currentTrackTitle,
  onToggleMute,
  onSetMasterVolume,
  onSetMusicVolume,
  onSetSfxVolume,
  onToggleMusic,
  onNextTrack,
  onPrevTrack,
  onTestSfx,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (
        containerRef.current &&
        target &&
        !containerRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, {
      passive: true,
    });
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const effectiveMaster = muted ? 0 : clamp01(masterVolume);
  const showActiveDot = musicPlaying && !muted;

  const TriggerIcon = muted || effectiveMaster === 0
    ? VolumeX
    : effectiveMaster < 0.45
      ? Volume1
      : Volume2;

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      <style>{SLIDER_STYLES}</style>

      {/* Compact TopBar trigger button */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Audio & Musik öffnen"
        title="Audio & Musik"
        className={`imperial-btn relative h-7 w-7 rounded-sm p-0 transition-transform duration-150 ${
          open ? 'border-[#d4af37] text-[#f6d860]' : ''
        } ${muted ? 'text-slate-400 hover:text-slate-200' : 'text-[#f3d576]'}`}
      >
        <TriggerIcon className="h-3.5 w-3.5" />
        {showActiveDot && (
          <span
            aria-hidden="true"
            className="animate-pulse-gold pointer-events-none absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-[#f6d860] shadow-[0_0_6px_rgba(246,216,96,0.95)]"
          />
        )}
      </button>

      {/* Floating Popover (below-right) */}
      <div
        role="dialog"
        aria-label="Audio & Musik"
        aria-hidden={!open}
        className={`imperial-panel absolute right-0 top-[calc(100%+8px)] z-[100] w-72 origin-top-right overflow-hidden rounded-sm transition-[opacity,transform] duration-150 ease-out will-change-transform ${
          open
            ? 'pointer-events-auto translate-y-0 scale-100 opacity-100'
            : 'pointer-events-none -translate-y-1.5 scale-95 opacity-0'
        }`}
      >
        {/* Header */}
        <div className="imperial-header flex items-center justify-between px-3 py-2">
          <div className="flex items-center gap-2">
            <Music className="h-3.5 w-3.5 text-[#d4af37]" />
            <span className="font-royal text-xs font-semibold tracking-wider text-[#f3d576] text-gold-glow">
              Audio &amp; Musik
            </span>
          </div>
          <button
            type="button"
            onClick={onToggleMute}
            aria-pressed={muted}
            title={muted ? 'Ton einschalten' : 'Stummschalten'}
            className={`imperial-btn h-6 gap-1 rounded-sm px-2 text-[10px] uppercase ${
              muted
                ? 'border-rose-500/50 text-rose-300 hover:border-rose-400 hover:text-rose-200'
                : 'text-slate-200'
            }`}
          >
            {muted ? (
              <>
                <VolumeX className="h-3 w-3" />
                <span>Stumm</span>
              </>
            ) : (
              <>
                <Volume2 className="h-3 w-3 text-[#d4af37]" />
                <span>Aktiv</span>
              </>
            )}
          </button>
        </div>

        <div className="flex flex-col gap-3 p-3">
          {/* Now Playing Card */}
          <div className="imperial-recessed-slot flex flex-col gap-2 rounded-sm p-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    showActiveDot
                      ? 'animate-pulse-gold bg-[#f6d860] shadow-[0_0_6px_rgba(246,216,96,0.9)]'
                      : 'bg-slate-600'
                  }`}
                />
                <div className="min-w-0">
                  <div className="font-royal text-[9px] uppercase tracking-widest text-slate-400">
                    {musicPlaying ? 'Es spielt' : 'Pausiert'}
                  </div>
                  <div
                    className="truncate font-parchment text-sm leading-tight text-slate-100"
                    title={currentTrackTitle}
                  >
                    {currentTrackTitle || '—'}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-center gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={onPrevTrack}
                aria-label="Vorheriger Titel"
                title="Vorheriger Titel"
                className="imperial-btn h-7 w-7 rounded-sm p-0"
              >
                <SkipBack className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onToggleMusic}
                aria-label={musicPlaying ? 'Musik pausieren' : 'Musik abspielen'}
                title={musicPlaying ? 'Pause' : 'Abspielen'}
                className="imperial-btn-gold inline-flex h-7 items-center justify-center gap-1.5 rounded-sm px-3 text-[11px]"
              >
                {musicPlaying ? (
                  <>
                    <Pause className="h-3 w-3" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3 w-3" />
                    <span>Abspielen</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onNextTrack}
                aria-label="Nächster Titel"
                title="Nächster Titel"
                className="imperial-btn h-7 w-7 rounded-sm p-0"
              >
                <SkipForward className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="regal-divider" />

          {/* Volume Sliders */}
          <div className="flex flex-col gap-2.5">
            <VolumeSlider
              id="audio-master-volume"
              label="Gesamt"
              value={masterVolume}
              muted={muted}
              onChange={onSetMasterVolume}
            />
            <VolumeSlider
              id="audio-music-volume"
              label="Musik"
              value={musicVolume}
              muted={muted}
              onChange={onSetMusicVolume}
            />
            <VolumeSlider
              id="audio-sfx-volume"
              label="Effekte"
              value={sfxVolume}
              muted={muted}
              onChange={onSetSfxVolume}
            />
          </div>

          {/* Subtle Test SFX Button */}
          {onTestSfx && (
            <>
              <div className="regal-divider" />
              <button
                type="button"
                onClick={onTestSfx}
                disabled={muted}
                className="imperial-btn h-7 w-full gap-1.5 rounded-sm text-[11px] text-slate-200 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Bell className="h-3 w-3 text-[#d4af37]" />
                <span>Sound testen</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default AudioControlPopover;
