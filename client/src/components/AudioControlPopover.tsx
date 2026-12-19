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

function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function getSliderBackground(percent: number, disabled: boolean): string {
  const fill = disabled ? '#4a3c24' : '#b8964e';
  return `linear-gradient(90deg, ${fill} 0%, ${fill} ${percent}%, #201b17 ${percent}%, #201b17 100%)`;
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
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between font-sans-ui text-[11px]">
        <label htmlFor={id} className="text-[#c2b49a]">
          {label}
        </label>
        <span
          className={`tabular-nums font-medium ${
            muted ? 'text-[#8a7d66]' : 'text-[#e8dec6]'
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
        className="px-slider w-full h-1 rounded-none appearance-none cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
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

  const TriggerIcon = muted || effectiveMaster === 0
    ? VolumeX
    : effectiveMaster < 0.45
      ? Volume1
      : Volume2;

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      {/* Compact square matte TopBar trigger */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Audio & Musik öffnen"
        title="Audio & Musik"
        className={`w-7 h-7 rounded-[2px] flex items-center justify-center border transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#c4a052] ${
          open
            ? 'bg-[#261f15] border-[#6e5932] text-[#e8dec6] shadow-[inset_0_2px_0_#c4a052]'
            : 'bg-[#191512] border-[#4a3c24] hover:bg-[#201b17] hover:border-[#6e5932]'
        } ${muted ? 'text-[#8a7d66] hover:text-[#c2b49a]' : 'text-[#c4a052]'}`}
      >
        <TriggerIcon className="w-3.5 h-3.5" aria-hidden="true" />
      </button>

      {/* Flat matte popover */}
      <div
        role="dialog"
        aria-label="Audio & Musik"
        aria-hidden={!open}
        className={`px-panel absolute right-0 top-[calc(100%+6px)] z-[100] w-64 rounded-[2px] bg-[#14110f] border border-[#6e5932] shadow-xl origin-top-right overflow-hidden font-sans-ui transition-opacity duration-150 ${
          open
            ? 'pointer-events-auto opacity-100'
            : 'pointer-events-none opacity-0'
        }`}
      >
        {/* Header */}
        <div className="px-header flex items-center justify-between px-3 py-2 bg-[#191512] border-b border-[#4a3c24]">
          <div className="flex items-center gap-1.5">
            <Music className="w-3.5 h-3.5 text-[#b8964e]" aria-hidden="true" />
            <span className="text-[12px] font-semibold text-[#e8dec6]">
              Audio &amp; Musik
            </span>
          </div>
          <button
            type="button"
            onClick={onToggleMute}
            aria-pressed={muted}
            title={muted ? 'Ton einschalten' : 'Stummschalten'}
            className={`h-6 px-2 rounded-[2px] border text-[11px] font-medium inline-flex items-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#c4a052] ${
              muted
                ? 'bg-[#251715] border-[#c4544a]/60 text-[#c4544a] hover:border-[#c4544a]'
                : 'bg-[#201b17] border-[#4a3c24] text-[#c2b49a] hover:border-[#6e5932] hover:text-[#e8dec6]'
            }`}
          >
            {muted ? (
              <>
                <VolumeX className="w-3 h-3" aria-hidden="true" />
                <span>Stumm</span>
              </>
            ) : (
              <>
                <Volume2 className="w-3 h-3 text-[#b8964e]" aria-hidden="true" />
                <span>Aktiv</span>
              </>
            )}
          </button>
        </div>

        <div className="flex flex-col gap-3 p-3">
          {/* Now Playing + Transport */}
          <div className="flex flex-col gap-2 bg-[#0f0c0a] border border-[#332a1d] rounded-[2px] p-2">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span
                className="truncate text-[12px] font-medium text-[#e8dec6]"
                title={currentTrackTitle}
              >
                {currentTrackTitle || '—'}
              </span>
              <span className="text-[10px] text-[#8a7d66] shrink-0">
                {musicPlaying && !muted ? 'Spielt' : 'Pausiert'}
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onPrevTrack}
                aria-label="Vorheriger Titel"
                title="Vorheriger Titel"
                className="h-7 w-8 rounded-[2px] bg-[#191512] border border-[#4a3c24] text-[#c2b49a] hover:bg-[#201b17] hover:border-[#6e5932] hover:text-[#e8dec6] flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#c4a052]"
              >
                <SkipBack className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onToggleMusic}
                aria-label={musicPlaying ? 'Musik pausieren' : 'Musik abspielen'}
                title={musicPlaying ? 'Pause' : 'Abspielen'}
                className="flex-1 h-7 rounded-[2px] bg-[#2a2115] border border-[#b8964e] text-[#e8dec6] hover:bg-[#352a1b] text-[11px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#c4a052]"
              >
                {musicPlaying ? (
                  <>
                    <Pause className="w-3 h-3" aria-hidden="true" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3 h-3" aria-hidden="true" />
                    <span>Abspielen</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onNextTrack}
                aria-label="Nächster Titel"
                title="Nächster Titel"
                className="h-7 w-8 rounded-[2px] bg-[#191512] border border-[#4a3c24] text-[#c2b49a] hover:bg-[#201b17] hover:border-[#6e5932] hover:text-[#e8dec6] flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#c4a052]"
              >
                <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Volume Faders */}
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

          {/* Footer Test SFX Button */}
          {onTestSfx && (
            <div className="pt-2 border-t border-[#332a1d]">
              <button
                type="button"
                onClick={onTestSfx}
                disabled={muted}
                className="w-full h-7 rounded-[2px] bg-[#191512] border border-[#4a3c24] text-[#c2b49a] hover:bg-[#201b17] hover:border-[#6e5932] hover:text-[#e8dec6] text-[11px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#c4a052]"
              >
                <Bell className="w-3 h-3 text-[#b8964e]" aria-hidden="true" />
                <span>Ton testen</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default AudioControlPopover;
