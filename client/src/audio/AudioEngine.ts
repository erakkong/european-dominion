export type TrackMood = 'peace' | 'war';

export type SfxName =
  | 'click'
  | 'clickSecondary'
  | 'armySelect'
  | 'armyMove'
  | 'build'
  | 'battle'
  | 'advantage'
  | 'coin'
  | 'panelOpen'
  | 'panelClose'
  | 'cannon'
  | 'fanfare'
  | 'straitToll'
  | 'tickSpeed'
  | 'pause'
  | 'save'
  | 'load'
  | 'error'
  | 'chat'
  | 'notification';

export type FileSfxName =
  | 'click'
  | 'clickSecondary'
  | 'armySelect'
  | 'armyMove'
  | 'build'
  | 'battle'
  | 'advantage';

export interface TrackInfo {
  readonly id: string;
  readonly title: string;
  readonly mood: TrackMood;
  readonly type: 'file' | 'procedural';
  readonly src?: string;
}

export interface AudioSettings {
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  muted: boolean;
  ambientSynthEnabled: boolean;
  currentTrackId: string;
}

export interface AudioState extends AudioSettings {
  musicPlaying: boolean;
  unlocked: boolean;
  tracks: readonly TrackInfo[];
}

interface ChordDef {
  readonly bass: number;
  readonly tones: readonly number[];
  readonly melody: readonly (number | null)[];
}

interface BaroqueSection {
  readonly name: string;
  readonly chords: readonly ChordDef[];
}

interface ActiveMusicFade {
  rafId: number | null;
  target: number;
}

interface FileTrackNode {
  audio: HTMLAudioElement;
  trackId: string;
  source: MediaElementAudioSourceNode | null;
  gainNode: GainNode | null;
  useWebAudio: boolean;
  currentGain: number;
}

interface AmbientGraph {
  bus: GainNode;
  roomSource: AudioBufferSourceNode;
  roomFilter: BiquadFilterNode;
  windSource: AudioBufferSourceNode;
  windFilter: BiquadFilterNode;
  windPan: StereoPannerNode;
  windFilterLfo: OscillatorNode;
  windPanLfo: OscillatorNode;
  droneOscs: OscillatorNode[];
  droneFilter: BiquadFilterNode;
  droneAmpGain: GainNode;
  droneLfo: OscillatorNode;
  reverbTap: GainNode;
  cleanupNodes: AudioNode[];
}

interface AudioWindow extends Window {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
}

const STORAGE_KEY = 'pax_audio_settings';
const SFX_THROTTLE_MS = 40;
const MANUAL_CROSSFADE_MS = 1200;
const MOOD_CROSSFADE_MS = 2200;
const MOOD_DWELL_COOLDOWN_MS = 8000;

const BAROQUE_SCHEDULER_INTERVAL_MS = 100;
const BAROQUE_LOOKAHEAD_SEC = 0.22;
const BAROQUE_STEP_SEC = 0.43; // ~70 BPM eighth-note chamber pulse

const DEFAULT_SETTINGS: AudioSettings = {
  masterVolume: 0.7,
  musicVolume: 0.45,
  sfxVolume: 0.65,
  muted: false,
  ambientSynthEnabled: false,
  currentTrackId: 'imperial_court',
};

const FILE_SFX_MAP: Record<FileSfxName, string> = {
  click: '/assets/audio/click.ogg',
  clickSecondary: '/assets/audio/click2.ogg',
  armySelect: '/assets/audio/armyClick.ogg',
  armyMove: '/assets/audio/action_move.ogg',
  build: '/assets/audio/build.ogg',
  battle: '/assets/audio/battle.ogg',
  advantage: '/assets/audio/advantage0.ogg',
};

export const TRACKS: readonly TrackInfo[] = [
  {
    id: 'imperial_court',
    title: 'Imperial Court',
    mood: 'peace',
    type: 'file',
    src: encodeURI('/assets/audio/High Elves Theme.ogg'),
  },
  {
    id: 'drums_of_campaign',
    title: 'Drums of Campaign',
    mood: 'war',
    type: 'file',
    src: encodeURI('/assets/audio/KOL_Battle_01.ogg'),
  },
  {
    id: 'procedural_baroque',
    title: 'Baroque Chamber (Synth)',
    mood: 'peace',
    type: 'procedural',
  },
];

// Four rotating chamber sections: Theme A (Dm), Theme B (F major lift), Bridge (Bb-Gm-A7), Cadence
const BAROQUE_SECTIONS: readonly BaroqueSection[] = [
  {
    name: 'theme_a_dm',
    chords: [
      {
        bass: 146.83, // D3
        tones: [293.66, 349.23, 440.0, 587.33],
        melody: [587.33, null, 659.25, null, 698.46, null, 587.33, null],
      },
      {
        bass: 116.54, // Bb2
        tones: [233.08, 293.66, 349.23, 466.16],
        melody: [587.33, null, 523.25, null, 466.16, null, 440.0, null],
      },
      {
        bass: 98.0, // G2
        tones: [196.0, 233.08, 293.66, 392.0],
        melody: [392.0, null, 466.16, null, 587.33, null, 523.25, null],
      },
      {
        bass: 110.0, // A2
        tones: [220.0, 277.18, 329.63, 440.0],
        melody: [440.0, null, 554.37, null, 523.25, null, 440.0, null],
      },
    ],
  },
  {
    name: 'theme_b_f_lift',
    chords: [
      {
        bass: 174.61, // F3
        tones: [261.63, 349.23, 440.0, 523.25],
        melody: [698.46, null, 659.25, null, 587.33, null, 523.25, null],
      },
      {
        bass: 130.81, // C3
        tones: [261.63, 329.63, 392.0, 523.25],
        melody: [659.25, null, 783.99, null, 659.25, null, 587.33, null],
      },
      {
        bass: 146.83, // D3
        tones: [293.66, 349.23, 440.0, 587.33],
        melody: [587.33, null, 523.25, null, 698.46, null, 659.25, null],
      },
      {
        bass: 130.81, // C3
        tones: [261.63, 329.63, 392.0, 587.33],
        melody: [523.25, null, null, 440.0, 523.25, null, null, null],
      },
    ],
  },
  {
    name: 'bridge_bb_gm_a7',
    chords: [
      {
        bass: 116.54, // Bb2
        tones: [233.08, 293.66, 349.23, 466.16],
        melody: [698.46, null, null, 659.25, 587.33, null, 466.16, null],
      },
      {
        bass: 98.0, // G2
        tones: [196.0, 233.08, 293.66, 392.0],
        melody: [587.33, null, 523.25, null, 466.16, null, 392.0, null],
      },
      {
        bass: 110.0, // A2
        tones: [220.0, 277.18, 329.63, 392.0],
        melody: [440.0, null, 493.88, null, 554.37, null, 587.33, null],
      },
      {
        bass: 110.0, // A7 sus/resolve
        tones: [220.0, 277.18, 329.63, 440.0],
        melody: [659.25, null, null, 554.37, 440.0, null, null, null],
      },
    ],
  },
  {
    name: 'cadence',
    chords: [
      {
        bass: 146.83, // Dm
        tones: [293.66, 349.23, 440.0, 523.25],
        melody: [587.33, null, 523.25, null, 440.0, null, 392.0, null],
      },
      {
        bass: 98.0, // Gm
        tones: [196.0, 233.08, 293.66, 392.0],
        melody: [466.16, null, 440.0, null, 392.0, null, 349.23, null],
      },
      {
        bass: 110.0, // A7
        tones: [220.0, 277.18, 329.63, 392.0],
        melody: [329.63, null, 440.0, null, 554.37, null, 440.0, null],
      },
      {
        bass: 146.83, // Dm home
        tones: [293.66, 349.23, 440.0, 587.33],
        melody: [587.33, null, null, null, 440.0, null, null, null],
      },
    ],
  },
];

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function jitter(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function equalPowerIn(ratio: number): number {
  return Math.sin(clamp01(ratio) * Math.PI * 0.5);
}

function equalPowerOut(ratio: number): number {
  return Math.cos(clamp01(ratio) * Math.PI * 0.5);
}

function isFileSfxName(name: SfxName): name is FileSfxName {
  return name in FILE_SFX_MAP;
}

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as AudioWindow;
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

export class AudioEngine {
  private settings: AudioSettings;
  private musicPlaying = false;
  private unlocked = false;
  private listeners = new Set<(state: AudioState) => void>();

  // Mastering bus graph
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterCompressor: DynamicsCompressorNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicDuckGain: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private ambientGain: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbSend: GainNode | null = null;
  private sfxReverbSend: GainNode | null = null;
  private reverbReturn: GainNode | null = null;

  private sfxBuffers = new Map<FileSfxName, AudioBuffer>();
  private sfxLoadPromises = new Map<FileSfxName, Promise<AudioBuffer | null>>();
  private sfxFailed = new Set<FileSfxName>();
  private sfxHtmlPool = new Map<FileSfxName, HTMLAudioElement>();
  private noiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private lastSfxTime = new Map<SfxName, number>();

  private activeFileNode: FileTrackNode | null = null;
  private activeFade: ActiveMusicFade = { rafId: null, target: 0 };
  private fadingOutNodes = new Set<FileTrackNode>();

  // Music ducking state
  private duckReleaseTimer: number | null = null;

  // Mood hysteresis state
  private currentMood: TrackMood | null = null;
  private lastMoodSwitchMs = 0;

  // Procedural Baroque lookahead scheduler
  private baroqueTimer: number | null = null;
  private baroqueGain: GainNode | null = null;
  private baroqueNextTime = 0;
  private baroqueStep = 0;
  private baroqueSectionIdx = 0;
  private baroqueChordIdx = 0;

  // 3-layer atmospheric ambience bed
  private ambientGraph: AmbientGraph | null = null;

  private unlockHandler: (() => void) | null = null;
  private preloadStarted = false;

  constructor() {
    this.settings = this.loadSettings();
    this.bindAutoUnlock();
  }

  // ---------------------------------------------------------------------------
  // Public State & Subscription API
  // ---------------------------------------------------------------------------

  getState(): AudioState {
    return {
      ...this.settings,
      musicPlaying: this.musicPlaying,
      unlocked: this.unlocked,
      tracks: TRACKS,
    };
  }

  getTracks(): readonly TrackInfo[] {
    return TRACKS;
  }

  subscribe(cb: (state: AudioState) => void): () => void {
    this.listeners.add(cb);
    cb(this.getState());
    return () => {
      this.listeners.delete(cb);
    };
  }

  setMasterVolume(volume: number): void {
    const next = clamp01(volume);
    if (this.settings.masterVolume === next) return;
    this.settings.masterVolume = next;
    this.applyVolumes();
    this.saveSettings();
    this.emit();
  }

  setMusicVolume(volume: number): void {
    const next = clamp01(volume);
    if (this.settings.musicVolume === next) return;
    this.settings.musicVolume = next;
    this.applyVolumes();
    this.saveSettings();
    this.emit();
  }

  setSfxVolume(volume: number): void {
    const next = clamp01(volume);
    if (this.settings.sfxVolume === next) return;
    this.settings.sfxVolume = next;
    this.applyVolumes();
    this.saveSettings();
    this.emit();
  }

  setMuted(muted: boolean): void {
    if (this.settings.muted === muted) return;
    this.settings.muted = muted;
    this.applyVolumes();
    this.saveSettings();
    this.emit();
  }

  toggleMute(): boolean {
    this.setMuted(!this.settings.muted);
    return this.settings.muted;
  }

  setAmbientSynthEnabled(enabled: boolean): void {
    if (this.settings.ambientSynthEnabled === enabled) return;
    this.settings.ambientSynthEnabled = enabled;
    this.syncAmbientPad();
    this.saveSettings();
    this.emit();
  }

  unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => undefined);
      }
      return;
    }

    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }

    this.unlocked = true;
    this.removeAutoUnlockListeners();

    if (!this.preloadStarted) {
      this.preloadStarted = true;
      this.preloadAllSfx();
    }

    this.syncAmbientPad();

    if (this.musicPlaying) {
      this.startCurrentTrack(MANUAL_CROSSFADE_MS);
    }

    this.emit();
  }

  // ---------------------------------------------------------------------------
  // SFX Playback
  // ---------------------------------------------------------------------------

  playSfx(name: SfxName, volumeScale = 1): void {
    if (this.settings.muted || this.settings.masterVolume <= 0 || this.settings.sfxVolume <= 0) {
      return;
    }

    const now = performance.now();
    const prev = this.lastSfxTime.get(name) ?? 0;
    if (now - prev < SFX_THROTTLE_MS) {
      return;
    }
    this.lastSfxTime.set(name, now);

    const ctx = this.ensureContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }

    // Music ducking on dramatic/ceremonial cues
    this.triggerDuckForSfx(name);

    const gainScale = clamp01(volumeScale) * jitter(0.94, 1.06);

    if (isFileSfxName(name)) {
      this.playFileSfx(name, ctx, gainScale);
      return;
    }

    this.playSynthSfx(name, ctx, gainScale);
  }

  // ---------------------------------------------------------------------------
  // Music Engine
  // ---------------------------------------------------------------------------

  playMusic(trackId?: string): void {
    if (trackId) {
      const target = TRACKS.find((t) => t.id === trackId);
      if (target) {
        this.settings.currentTrackId = target.id;
        this.currentMood = target.mood;
        this.applyAmbientMood(target.mood);
        this.saveSettings();
      }
    }

    this.musicPlaying = true;
    this.unlock();
    this.startCurrentTrack(MANUAL_CROSSFADE_MS);
    this.emit();
  }

  pauseMusic(): void {
    if (!this.musicPlaying) return;
    this.musicPlaying = false;
    this.fadeOutActiveFile(MANUAL_CROSSFADE_MS * 0.8);
    this.stopBaroqueLoop(true, 0.7);
    this.emit();
  }

  toggleMusic(): boolean {
    if (this.musicPlaying) {
      this.pauseMusic();
    } else {
      this.playMusic();
    }
    return this.musicPlaying;
  }

  selectTrack(trackId: string, autoPlay = true): void {
    const target = TRACKS.find((t) => t.id === trackId);
    if (!target) return;

    const changed = this.settings.currentTrackId !== target.id;
    this.settings.currentTrackId = target.id;
    this.currentMood = target.mood;
    this.lastMoodSwitchMs = performance.now();
    this.applyAmbientMood(target.mood);
    this.saveSettings();

    if (autoPlay) {
      this.musicPlaying = true;
      this.unlock();
      if (changed || (!this.activeFileNode && this.baroqueTimer === null)) {
        this.startCurrentTrack(MANUAL_CROSSFADE_MS);
      }
    } else if (changed && this.musicPlaying) {
      this.startCurrentTrack(MANUAL_CROSSFADE_MS);
    }

    this.emit();
  }

  nextTrack(): void {
    const idx = TRACKS.findIndex((t) => t.id === this.settings.currentTrackId);
    const next = TRACKS[(idx + 1 + TRACKS.length) % TRACKS.length];
    this.selectTrack(next.id, true);
  }

  prevTrack(): void {
    const idx = TRACKS.findIndex((t) => t.id === this.settings.currentTrackId);
    const prev = TRACKS[(idx - 1 + TRACKS.length) % TRACKS.length];
    this.selectTrack(prev.id, true);
  }

  setMood(mood: TrackMood): void {
    if (this.currentMood === mood && this.musicPlaying) return;

    const nowMs = performance.now();
    // 8s minimum mood dwell cooldown so rapid event flapping doesn't restart tracks
    if (
      this.currentMood !== null &&
      this.currentMood !== mood &&
      nowMs - this.lastMoodSwitchMs < MOOD_DWELL_COOLDOWN_MS
    ) {
      this.applyAmbientMood(mood);
      return;
    }

    this.currentMood = mood;
    this.lastMoodSwitchMs = nowMs;
    this.applyAmbientMood(mood);

    const current = this.getCurrentTrack();
    if (current.mood === mood) {
      return;
    }

    const matching = TRACKS.find((t) => t.mood === mood);
    if (!matching) return;

    this.settings.currentTrackId = matching.id;
    this.saveSettings();

    if (this.musicPlaying) {
      this.startCurrentTrack(MOOD_CROSSFADE_MS);
    }

    this.emit();
  }

  dispose(): void {
    this.removeAutoUnlockListeners();
    if (this.duckReleaseTimer !== null) {
      window.clearTimeout(this.duckReleaseTimer);
      this.duckReleaseTimer = null;
    }
    this.stopBaroqueLoop(false, 0);
    this.stopAmbientPad();
    this.cancelActiveFade();

    if (this.activeFileNode) {
      this.teardownFileNode(this.activeFileNode);
      this.activeFileNode = null;
    }

    for (const node of this.fadingOutNodes) {
      this.teardownFileNode(node);
    }
    this.fadingOutNodes.clear();

    this.sfxHtmlPool.clear();
    this.sfxBuffers.clear();
    this.sfxLoadPromises.clear();
    this.listeners.clear();

    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
    this.masterGain = null;
    this.masterCompressor = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.musicDuckGain = null;
    this.musicFilter = null;
    this.ambientGain = null;
    this.reverbNode = null;
    this.reverbSend = null;
    this.sfxReverbSend = null;
    this.reverbReturn = null;
  }

  // ---------------------------------------------------------------------------
  // Internals: Persistence & Events
  // ---------------------------------------------------------------------------

  private loadSettings(): AudioSettings {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_SETTINGS };
    }
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== 'object' || parsed === null) {
        return { ...DEFAULT_SETTINGS };
      }
      const record = parsed as Record<string, unknown>;
      const trackId =
        typeof record.currentTrackId === 'string' &&
        TRACKS.some((t) => t.id === record.currentTrackId)
          ? record.currentTrackId
          : DEFAULT_SETTINGS.currentTrackId;

      return {
        masterVolume:
          typeof record.masterVolume === 'number'
            ? clamp01(record.masterVolume)
            : DEFAULT_SETTINGS.masterVolume,
        musicVolume:
          typeof record.musicVolume === 'number'
            ? clamp01(record.musicVolume)
            : DEFAULT_SETTINGS.musicVolume,
        sfxVolume:
          typeof record.sfxVolume === 'number'
            ? clamp01(record.sfxVolume)
            : DEFAULT_SETTINGS.sfxVolume,
        muted:
          typeof record.muted === 'boolean' ? record.muted : DEFAULT_SETTINGS.muted,
        ambientSynthEnabled:
          typeof record.ambientSynthEnabled === 'boolean'
            ? record.ambientSynthEnabled
            : DEFAULT_SETTINGS.ambientSynthEnabled,
        currentTrackId: trackId,
      };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  private saveSettings(): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignore storage quota or privacy errors
    }
  }

  private emit(): void {
    const snapshot = this.getState();
    for (const cb of this.listeners) {
      try {
        cb(snapshot);
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  private bindAutoUnlock(): void {
    if (typeof window === 'undefined') return;
    const handler = (): void => {
      this.unlock();
    };
    this.unlockHandler = handler;
    window.addEventListener('pointerdown', handler, { passive: true });
    window.addEventListener('keydown', handler, { passive: true });
  }

  private removeAutoUnlockListeners(): void {
    if (typeof window === 'undefined' || !this.unlockHandler) return;
    window.removeEventListener('pointerdown', this.unlockHandler);
    window.removeEventListener('keydown', this.unlockHandler);
    this.unlockHandler = null;
  }

  // ---------------------------------------------------------------------------
  // Internals: Mastering Web Audio Bus Graph & Reverb IR
  // ---------------------------------------------------------------------------

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = getAudioContextConstructor();
    if (!Ctor) return null;

    const ctx = new Ctor();

    // Glue limiter / master dynamics compressor
    const masterCompressor = ctx.createDynamicsCompressor();
    masterCompressor.threshold.value = -10;
    masterCompressor.knee.value = 12;
    masterCompressor.ratio.value = 3;
    masterCompressor.attack.value = 0.008;
    masterCompressor.release.value = 0.18;

    const masterGain = ctx.createGain();
    const sfxGain = ctx.createGain();
    const musicGain = ctx.createGain();
    const musicDuckGain = ctx.createGain();
    musicDuckGain.gain.value = 1;

    const musicFilter = ctx.createBiquadFilter();
    musicFilter.type = 'lowpass';
    musicFilter.frequency.value = 18500;
    musicFilter.Q.value = 0.5;

    const ambientGain = ctx.createGain();

    // Shared procedural stereo ConvolverNode reverb bus (~2.2s, 18ms pre-delay)
    const reverbNode = ctx.createConvolver();
    reverbNode.buffer = this.createReverbImpulseResponse(ctx, 2.2, 0.018);

    const reverbSend = ctx.createGain();
    reverbSend.gain.value = 0.42;

    const sfxReverbSend = ctx.createGain();
    sfxReverbSend.gain.value = 0.55;

    const reverbReturn = ctx.createGain();
    reverbReturn.gain.value = 0.65;

    // Routing graph
    // Music: musicFilter -> musicDuckGain -> musicGain -> masterCompressor
    musicFilter.connect(musicDuckGain);
    musicDuckGain.connect(musicGain);
    musicGain.connect(masterCompressor);

    // SFX: dry sfxGain -> masterCompressor (wet per-sound taps go to sfxReverbSend)
    sfxGain.connect(masterCompressor);
    sfxReverbSend.connect(reverbNode);

    // Shared reverb send (baroque chamber, ambience, etc.)
    reverbSend.connect(reverbNode);

    // Reverb return -> masterCompressor
    reverbNode.connect(reverbReturn);
    reverbReturn.connect(masterCompressor);

    // Ambience -> masterCompressor
    ambientGain.connect(masterCompressor);

    // Final stage: masterCompressor -> masterGain -> destination
    masterCompressor.connect(masterGain);
    masterGain.connect(ctx.destination);

    this.ctx = ctx;
    this.masterGain = masterGain;
    this.masterCompressor = masterCompressor;
    this.sfxGain = sfxGain;
    this.musicGain = musicGain;
    this.musicDuckGain = musicDuckGain;
    this.musicFilter = musicFilter;
    this.ambientGain = ambientGain;
    this.reverbNode = reverbNode;
    this.reverbSend = reverbSend;
    this.sfxReverbSend = sfxReverbSend;
    this.reverbReturn = reverbReturn;

    this.applyVolumes();
    return ctx;
  }

  private createReverbImpulseResponse(
    ctx: AudioContext,
    durationSec: number,
    preDelaySec: number,
  ): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const totalLength = Math.max(1, Math.floor(sampleRate * durationSec));
    const preDelaySamples = Math.floor(sampleRate * preDelaySec);
    const buffer = ctx.createBuffer(2, totalLength, sampleRate);

    for (let ch = 0; ch < 2; ch += 1) {
      const data = buffer.getChannelData(ch);
      let lpState = 0;
      // Slightly decorrelated darkening coefficient per stereo channel
      const decayRate = ch === 0 ? 3.45 : 3.6;

      for (let i = 0; i < totalLength; i += 1) {
        if (i < preDelaySamples) {
          data[i] = 0;
          continue;
        }
        const t = (i - preDelaySamples) / Math.max(1, totalLength - preDelaySamples);
        const env = Math.exp(-decayRate * t) * Math.min(1, (i - preDelaySamples) / (sampleRate * 0.008));

        // Subtle early reflections
        const earlyBump =
          i === preDelaySamples + Math.floor(sampleRate * (ch === 0 ? 0.011 : 0.015))
            ? 0.45
            : i === preDelaySamples + Math.floor(sampleRate * (ch === 0 ? 0.027 : 0.032))
              ? 0.25
              : 0;

        // Exponentially darkening lowpass filter coefficient as tail progresses
        const alpha = 0.36 * (1 - t * 0.78) + 0.04;
        const white = Math.random() * 2 - 1;
        lpState += alpha * (white - lpState);

        data[i] = (lpState * 0.85 + earlyBump) * env;
      }
    }

    return buffer;
  }

  private getEffectiveMusicVolume(): number {
    if (this.settings.muted) return 0;
    return clamp01(this.settings.masterVolume * this.settings.musicVolume);
  }

  private applyVolumes(): void {
    const now = this.ctx?.currentTime ?? 0;

    if (this.masterGain && this.ctx) {
      const targetMaster = this.settings.muted ? 0 : this.settings.masterVolume;
      this.masterGain.gain.setTargetAtTime(targetMaster, now, 0.03);
    }

    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.settings.sfxVolume, now, 0.03);
    }

    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(this.settings.musicVolume, now, 0.06);
    }

    if (this.ambientGain && this.ctx) {
      const targetAmbient = this.settings.ambientSynthEnabled
        ? Math.max(0.06, this.settings.musicVolume) * 0.28
        : 0;
      this.ambientGain.gain.setTargetAtTime(targetAmbient, now, 0.2);
    }

    if (this.activeFileNode && this.activeFade.rafId === null) {
      if (this.activeFileNode.useWebAudio && this.activeFileNode.gainNode && this.ctx) {
        this.activeFileNode.gainNode.gain.setTargetAtTime(1, now, 0.05);
        this.activeFileNode.currentGain = 1;
      } else {
        const vol = this.getEffectiveMusicVolume();
        this.activeFileNode.audio.volume = vol;
        this.activeFileNode.currentGain = vol;
      }
    }
  }

  private triggerDuckForSfx(name: SfxName): void {
    switch (name) {
      case 'battle':
      case 'cannon':
        this.duckMusic(0.58, 340, 820);
        break;
      case 'fanfare':
      case 'advantage':
        this.duckMusic(0.62, 480, 950);
        break;
      case 'straitToll':
      case 'save':
      case 'load':
        this.duckMusic(0.82, 260, 620);
        break;
      default:
        break;
    }
  }

  private duckMusic(amount: number, holdMs: number, releaseMs: number): void {
    const ctx = this.ctx;
    const duckGain = this.musicDuckGain;
    if (!ctx || !duckGain) return;

    const target = Math.max(0.1, Math.min(1, amount));
    const now = ctx.currentTime;

    duckGain.gain.cancelScheduledValues(now);
    duckGain.gain.setTargetAtTime(target, now, 0.035);

    if (this.duckReleaseTimer !== null) {
      window.clearTimeout(this.duckReleaseTimer);
      this.duckReleaseTimer = null;
    }

    const releaseSec = Math.max(0.08, releaseMs / 1000);
    this.duckReleaseTimer = window.setTimeout(() => {
      this.duckReleaseTimer = null;
      if (!this.ctx || !this.musicDuckGain) return;
      const t = this.ctx.currentTime;
      this.musicDuckGain.gain.cancelScheduledValues(t);
      this.musicDuckGain.gain.setTargetAtTime(1, t, releaseSec / 3);
    }, holdMs);
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 2.0);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private getPinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.pinkNoiseBuffer && this.pinkNoiseBuffer.sampleRate === ctx.sampleRate) {
      return this.pinkNoiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 3.0);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    // Paul Kellet's refined pink noise approximation
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;

    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }

    this.pinkNoiseBuffer = buffer;
    return buffer;
  }

  private sendToSfxReverb(ctx: AudioContext, node: AudioNode, amount: number): void {
    if (!this.sfxReverbSend || amount <= 0) return;
    const tap = ctx.createGain();
    tap.gain.value = amount;
    node.connect(tap);
    tap.connect(this.sfxReverbSend);
  }

  // ---------------------------------------------------------------------------
  // Internals: File SFX Loading & Humanized Playback
  // ---------------------------------------------------------------------------

  private preloadAllSfx(): void {
    const keys = Object.keys(FILE_SFX_MAP) as FileSfxName[];
    for (const key of keys) {
      void this.loadSfxBuffer(key);
    }
  }

  private loadSfxBuffer(name: FileSfxName): Promise<AudioBuffer | null> {
    const cached = this.sfxBuffers.get(name);
    if (cached) return Promise.resolve(cached);

    const existing = this.sfxLoadPromises.get(name);
    if (existing) return existing;

    if (this.sfxFailed.has(name)) {
      return Promise.resolve(null);
    }

    const ctx = this.ensureContext();
    if (!ctx) return Promise.resolve(null);

    const promise = fetch(FILE_SFX_MAP[name])
      .then((res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return res.arrayBuffer();
      })
      .then((buf) => ctx.decodeAudioData(buf))
      .then((decoded) => {
        this.sfxBuffers.set(name, decoded);
        return decoded;
      })
      .catch(() => {
        this.sfxFailed.add(name);
        return null;
      })
      .finally(() => {
        this.sfxLoadPromises.delete(name);
      });

    this.sfxLoadPromises.set(name, promise);
    return promise;
  }

  private getPlaybackRateJitter(name: FileSfxName): number {
    switch (name) {
      case 'battle':
      case 'build':
      case 'advantage':
        return jitter(0.98, 1.02);
      default:
        return jitter(0.96, 1.04);
    }
  }

  private playFileSfx(name: FileSfxName, ctx: AudioContext, gainScale: number): void {
    const t = ctx.currentTime;
    const buffer = this.sfxBuffers.get(name);
    const rate = this.getPlaybackRateJitter(name);

    // Special rich construction layering for 'build' (fixes duplicate build.ogg === click2.ogg)
    if (name === 'build') {
      if (buffer && this.sfxGain) {
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = rate * 0.92;

        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1350;

        const gain = ctx.createGain();
        gain.gain.value = gainScale * 0.68;

        source.connect(lp);
        lp.connect(gain);
        gain.connect(this.sfxGain);
        this.sendToSfxReverb(ctx, gain, 0.14);
        source.start(t);
      } else if (!this.sfxFailed.has(name)) {
        void this.loadSfxBuffer(name);
        this.tryHtmlAudioFallback(name, gainScale * 0.62, rate * 0.92);
      }

      // Always layer wooden/stone construction thump + brass confirmation harmonic
      this.synthBuildSignature(ctx, gainScale, t);
      return;
    }

    if (buffer && this.sfxGain) {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = rate;

      const gain = ctx.createGain();
      gain.gain.value = gainScale;
      source.connect(gain);
      gain.connect(this.sfxGain);

      if (name === 'battle') {
        this.sendToSfxReverb(ctx, gain, 0.36);
        this.synthCannonPowderLayer(ctx, gainScale * 0.35, t);
      } else if (name === 'advantage') {
        this.sendToSfxReverb(ctx, gain, 0.32);
      } else if (name === 'armyMove') {
        this.sendToSfxReverb(ctx, gain, 0.12);
      } else if (name === 'click') {
        // Subtle delicate brass glint on primary click
        this.synthTone(ctx, 'sine', 2180 * rate, 1640 * rate, 0.032, gainScale * 0.032, t);
      }

      source.start(t);
      return;
    }

    // Kick off decoding for next playback; try HTMLAudioElement pool or synth now
    if (!this.sfxFailed.has(name)) {
      void this.loadSfxBuffer(name);
    }

    if (this.tryHtmlAudioFallback(name, gainScale, rate)) {
      return;
    }

    this.playFileSfxSynthFallback(name, ctx, gainScale);
  }

  private tryHtmlAudioFallback(name: FileSfxName, gainScale: number, playbackRate = 1): boolean {
    if (typeof Audio === 'undefined' || this.sfxFailed.has(name)) return false;

    try {
      let audio = this.sfxHtmlPool.get(name);
      if (!audio) {
        audio = new Audio(FILE_SFX_MAP[name]);
        audio.preload = 'auto';
        this.sfxHtmlPool.set(name, audio);
      }
      const clone = audio.cloneNode(true) as HTMLAudioElement;
      clone.volume = clamp01(this.settings.masterVolume * this.settings.sfxVolume * gainScale);
      clone.playbackRate = playbackRate;
      const p = clone.play();
      if (p) {
        void p.catch(() => {
          this.sfxFailed.add(name);
        });
      }
      return true;
    } catch {
      this.sfxFailed.add(name);
      return false;
    }
  }

  private playFileSfxSynthFallback(name: FileSfxName, ctx: AudioContext, gainScale: number): void {
    const t = ctx.currentTime;
    switch (name) {
      case 'click':
        this.synthTactileWoodClick(ctx, gainScale, 860, true, t);
        break;
      case 'clickSecondary':
        this.synthTactileWoodClick(ctx, gainScale * 0.9, 610, false, t);
        break;
      case 'armySelect':
        this.synthTactileWoodClick(ctx, gainScale, 420, true, t);
        this.synthTone(ctx, 'triangle', 220, 145, 0.09, gainScale * 0.16, t);
        break;
      case 'armyMove':
        this.synthBandpassNoise(ctx, 480, 320, 1.4, 0.14, gainScale * 0.34, t, 0.12);
        this.synthTone(ctx, 'triangle', 150, 92, 0.08, gainScale * 0.12, t);
        break;
      case 'build':
        this.synthBuildSignature(ctx, gainScale, t);
        break;
      case 'battle':
        this.playSynthSfx('cannon', ctx, gainScale * 0.82);
        break;
      case 'advantage':
        this.playSynthSfx('fanfare', ctx, gainScale * 0.72);
        break;
    }
  }

  // ---------------------------------------------------------------------------
  // Internals: Humanized 3-Layer Tactile SFX Synthesizer
  // ---------------------------------------------------------------------------

  private synthBuildSignature(ctx: AudioContext, gainScale: number, t: number): void {
    const dest = this.sfxGain;
    if (!dest) return;

    // Layer 1: heavy wooden/stone construction thump (filtered triangle 160 -> 58Hz)
    const thumpOsc = ctx.createOscillator();
    thumpOsc.type = 'triangle';
    thumpOsc.frequency.setValueAtTime(160 * jitter(0.97, 1.03), t);
    thumpOsc.frequency.exponentialRampToValueAtTime(58, t + 0.14);

    const thumpFilter = ctx.createBiquadFilter();
    thumpFilter.type = 'lowpass';
    thumpFilter.frequency.setValueAtTime(420, t);
    thumpFilter.frequency.exponentialRampToValueAtTime(160, t + 0.15);

    const thumpEnv = ctx.createGain();
    thumpEnv.gain.setValueAtTime(0.0001, t);
    thumpEnv.gain.linearRampToValueAtTime(gainScale * 0.42, t + 0.008);
    thumpEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);

    thumpOsc.connect(thumpFilter);
    thumpFilter.connect(thumpEnv);
    thumpEnv.connect(dest);
    this.sendToSfxReverb(ctx, thumpEnv, 0.18);
    thumpOsc.start(t);
    thumpOsc.stop(t + 0.2);

    // Layer 2: 35ms crisp bandpass masonry/wood tap
    this.synthBandpassNoise(ctx, 980 * jitter(0.95, 1.05), 620, 2.2, 0.035, gainScale * 0.34, t, 0.14);

    // Layer 3: soft brass confirmation harmonic (~D5 = 587.33Hz, delayed 120ms)
    const chimeTime = t + 0.12;
    this.synthBell(ctx, 587.33, 0.42, gainScale * 0.11, chimeTime, 0.3);
    this.synthTone(ctx, 'sine', 293.66, 293.66, 0.36, gainScale * 0.06, chimeTime);
  }

  private synthTactileWoodClick(
    ctx: AudioContext,
    gainScale: number,
    baseFreq: number,
    withBrassGlint: boolean,
    t: number,
  ): void {
    const rate = jitter(0.96, 1.04);
    // Wood bandpass tick
    this.synthBandpassNoise(ctx, baseFreq * 1.45 * rate, baseFreq * 0.9 * rate, 3.2, 0.022, gainScale * 0.26, t, 0.05);
    // Body resonance thud
    this.synthTone(ctx, 'triangle', baseFreq * 0.42 * rate, Math.max(95, baseFreq * 0.2), 0.048, gainScale * 0.2, t);
    // Delicate brass glint for primary click
    if (withBrassGlint) {
      this.synthTone(ctx, 'sine', 2093 * rate, 1760 * rate, 0.03, gainScale * 0.045, t);
    }
  }

  private synthCannonPowderLayer(ctx: AudioContext, gainScale: number, t: number): void {
    const dest = this.sfxGain;
    if (!dest) return;

    // Sharp 15ms powder crack
    this.synthBandpassNoise(ctx, 2200, 900, 0.9, 0.015, gainScale * 0.55, t, 0.22);

    // Sub-boom 110 -> 32Hz
    this.synthTone(ctx, 'sine', 110 * jitter(0.97, 1.03), 32, 0.48, gainScale * 0.62, t);

    // Rolling lowpass rumble tail
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(640, t);
    filter.frequency.exponentialRampToValueAtTime(72, t + 0.85);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gainScale * 0.48, t + 0.018);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
    noise.connect(filter);
    filter.connect(env);
    env.connect(dest);
    this.sendToSfxReverb(ctx, env, 0.42);
    noise.start(t);
    noise.stop(t + 1.0);
  }

  private playSynthSfx(
    name: Exclude<SfxName, FileSfxName>,
    ctx: AudioContext,
    gainScale: number,
  ): void {
    const dest = this.sfxGain;
    if (!dest) return;
    const t = ctx.currentTime;

    switch (name) {
      case 'coin': {
        // Staggered 2-coin clink with inharmonic metallic partials
        this.synthMetallicCoin(ctx, 1318.5 * jitter(0.97, 1.03), 0.28, gainScale * 0.17, t);
        this.synthMetallicCoin(ctx, 1975.5 * jitter(0.97, 1.03), 0.36, gainScale * 0.14, t + 0.048);
        break;
      }
      case 'panelOpen': {
        // Parchment rustle double-bandpass noise envelope + muted wooden latch click
        this.synthBandpassNoise(ctx, 520, 1450, 1.8, 0.11, gainScale * 0.14, t, 0.08);
        this.synthBandpassNoise(ctx, 1600, 2900, 2.2, 0.09, gainScale * 0.09, t + 0.018, 0.08);
        this.synthTactileWoodClick(ctx, gainScale * 0.42, 620, false, t + 0.005);
        break;
      }
      case 'panelClose': {
        // Reverse parchment fold + darker latch thud
        this.synthBandpassNoise(ctx, 1320, 440, 1.8, 0.1, gainScale * 0.13, t, 0.07);
        this.synthBandpassNoise(ctx, 2400, 1100, 2.0, 0.08, gainScale * 0.08, t + 0.012, 0.06);
        this.synthTactileWoodClick(ctx, gainScale * 0.38, 430, false, t + 0.015);
        break;
      }
      case 'cannon': {
        this.synthCannonPowderLayer(ctx, gainScale, t);
        break;
      }
      case 'fanfare': {
        // Detuned dual-sawtooth brass section (D4 - A4 - D5) + warm formant lowpass sweep + stereo reverb
        const notes = [293.66, 440.0, 587.33];
        notes.forEach((freq, i) => {
          const start = t + i * 0.068;
          const pan = ctx.createStereoPanner();
          pan.pan.value = (i - 1) * 0.22;

          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.Q.value = 1.1;
          filter.frequency.setValueAtTime(380, start);
          filter.frequency.linearRampToValueAtTime(1950, start + 0.14);
          filter.frequency.exponentialRampToValueAtTime(640, start + 0.85);

          const env = ctx.createGain();
          env.gain.setValueAtTime(0.0001, start);
          env.gain.linearRampToValueAtTime(gainScale * 0.11, start + 0.065);
          env.gain.exponentialRampToValueAtTime(0.0001, start + 0.92);

          const oscA = ctx.createOscillator();
          oscA.type = 'sawtooth';
          oscA.frequency.setValueAtTime(freq, start);
          oscA.detune.value = -5;

          const oscB = ctx.createOscillator();
          oscB.type = 'sawtooth';
          oscB.frequency.setValueAtTime(freq, start);
          oscB.detune.value = 5;

          oscA.connect(filter);
          oscB.connect(filter);
          filter.connect(env);
          env.connect(pan);
          pan.connect(dest);
          this.sendToSfxReverb(ctx, pan, 0.45);

          oscA.start(start);
          oscB.start(start);
          oscA.stop(start + 0.95);
          oscB.stop(start + 0.95);
        });
        break;
      }
      case 'straitToll': {
        // Lush maritime ship bell sent heavily to ConvolverNode reverb
        this.synthBell(ctx, 523.25, 1.85, gainScale * 0.18, t, 0.72);
        this.synthBell(ctx, 1046.5, 1.35, gainScale * 0.09, t, 0.65);
        this.synthBell(ctx, 1567.98, 0.9, gainScale * 0.055, t, 0.6);
        this.synthBell(ctx, 622.25 * 2, 0.75, gainScale * 0.03, t + 0.005, 0.55); // slight bronze partial
        break;
      }
      case 'tickSpeed': {
        // Crisp clockwork escapement tick
        const r = jitter(0.97, 1.03);
        this.synthBandpassNoise(ctx, 3200 * r, 2100 * r, 4.5, 0.016, gainScale * 0.22, t, 0.03);
        this.synthTone(ctx, 'triangle', 1240 * r, 720 * r, 0.024, gainScale * 0.15, t);
        this.synthTone(ctx, 'triangle', 880 * r, 540 * r, 0.028, gainScale * 0.1, t + 0.022);
        break;
      }
      case 'pause': {
        // Warm descending cello fifth (G3 -> D3, with subtle octave body)
        this.synthCelloFifth(ctx, 196.0, 146.83, 0.36, gainScale * 0.22, t);
        this.synthCelloFifth(ctx, 293.66, 220.0, 0.32, gainScale * 0.1, t + 0.01);
        break;
      }
      case 'save': {
        // Wax seal thump + ascending brass chime
        this.synthTone(ctx, 'triangle', 165, 64, 0.12, gainScale * 0.28, t);
        this.synthBandpassNoise(ctx, 680, 320, 1.8, 0.04, gainScale * 0.16, t, 0.08);
        this.synthBell(ctx, 523.25, 0.34, gainScale * 0.15, t + 0.03, 0.28);
        this.synthBell(ctx, 659.25, 0.4, gainScale * 0.15, t + 0.1, 0.3);
        this.synthBell(ctx, 783.99, 0.52, gainScale * 0.17, t + 0.17, 0.35);
        break;
      }
      case 'load': {
        // Wax seal thump + descending brass chime
        this.synthTone(ctx, 'triangle', 150, 58, 0.12, gainScale * 0.26, t);
        this.synthBandpassNoise(ctx, 620, 290, 1.8, 0.04, gainScale * 0.14, t, 0.08);
        this.synthBell(ctx, 783.99, 0.34, gainScale * 0.14, t + 0.03, 0.28);
        this.synthBell(ctx, 659.25, 0.4, gainScale * 0.14, t + 0.1, 0.3);
        this.synthBell(ctx, 523.25, 0.52, gainScale * 0.16, t + 0.17, 0.35);
        break;
      }
      case 'error': {
        // Muted low wooden dissonant double-knock
        this.synthTone(ctx, 'triangle', 178, 108, 0.16, gainScale * 0.3, t);
        this.synthBandpassNoise(ctx, 420, 220, 2.2, 0.05, gainScale * 0.16, t, 0.05);
        this.synthTone(ctx, 'sine', 132, 86, 0.19, gainScale * 0.22, t + 0.065);
        break;
      }
      case 'chat': {
        // Light parchment quill flick + clear silver bell
        this.synthBandpassNoise(ctx, 1800, 2800, 2.0, 0.048, gainScale * 0.07, t, 0.08);
        this.synthBell(ctx, 1046.5, 0.24, gainScale * 0.14, t, 0.22);
        break;
      }
      case 'notification': {
        // Courtly twin bell interval (E5 -> A5)
        this.synthBell(ctx, 659.25, 0.42, gainScale * 0.16, t, 0.32);
        this.synthBell(ctx, 880.0, 0.6, gainScale * 0.16, t + 0.11, 0.38);
        break;
      }
    }
  }

  private synthMetallicCoin(
    ctx: AudioContext,
    freq: number,
    duration: number,
    peakGain: number,
    startTime: number,
  ): void {
    const dest = this.sfxGain;
    if (!dest) return;
    const partials = [
      { ratio: 1.0, amp: 1.0, dur: duration },
      { ratio: 2.756, amp: 0.34, dur: duration * 0.62 },
      { ratio: 4.18, amp: 0.18, dur: duration * 0.42 },
    ];
    for (const p of partials) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * p.ratio, startTime);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(Math.max(0.001, peakGain * p.amp), startTime + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + p.dur);

      osc.connect(env);
      env.connect(dest);
      this.sendToSfxReverb(ctx, env, 0.18);
      osc.start(startTime);
      osc.stop(startTime + p.dur + 0.02);
    }
  }

  private synthCelloFifth(
    ctx: AudioContext,
    startFreq: number,
    endFreq: number,
    duration: number,
    peakGain: number,
    startTime: number,
  ): void {
    const dest = this.sfxGain;
    if (!dest) return;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(startFreq, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), startTime + duration * 0.85);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, startTime);
    filter.frequency.exponentialRampToValueAtTime(240, startTime + duration);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.032);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(filter);
    filter.connect(env);
    env.connect(dest);
    this.sendToSfxReverb(ctx, env, 0.25);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.04);
  }

  private synthTone(
    ctx: AudioContext,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    duration: number,
    peakGain: number,
    startTime = ctx.currentTime,
  ): void {
    const dest = this.sfxGain;
    if (!dest) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), startTime + duration);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(Math.max(0.001, peakGain), startTime + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(env);
    env.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private synthBell(
    ctx: AudioContext,
    freq: number,
    duration: number,
    peakGain: number,
    startTime: number,
    reverbAmount = 0.22,
  ): void {
    const dest = this.sfxGain;
    if (!dest) return;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);

    const overtone = ctx.createOscillator();
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2.004, startTime);

    const overtoneGain = ctx.createGain();
    overtoneGain.gain.value = 0.24;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(Math.max(0.001, peakGain), startTime + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(env);
    overtone.connect(overtoneGain);
    overtoneGain.connect(env);
    env.connect(dest);
    this.sendToSfxReverb(ctx, env, reverbAmount);

    osc.start(startTime);
    overtone.start(startTime);
    osc.stop(startTime + duration + 0.03);
    overtone.stop(startTime + duration + 0.03);
  }

  private synthBandpassNoise(
    ctx: AudioContext,
    startFreq: number,
    endFreq: number,
    q: number,
    duration: number,
    peakGain: number,
    startTime = ctx.currentTime,
    reverbAmount = 0,
  ): void {
    const dest = this.sfxGain;
    if (!dest) return;

    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(80, startFreq), startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, endFreq), startTime + duration);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(Math.max(0.001, peakGain), startTime + Math.min(0.012, duration * 0.3));
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    noise.connect(filter);
    filter.connect(env);
    env.connect(dest);
    if (reverbAmount > 0) {
      this.sendToSfxReverb(ctx, env, reverbAmount);
    }
    noise.start(startTime);
    noise.stop(startTime + duration + 0.02);
  }

  // ---------------------------------------------------------------------------
  // Internals: Music Engine (MediaElementAudioSourceNode + Equal-Power Crossfade)
  // ---------------------------------------------------------------------------

  private getCurrentTrack(): TrackInfo {
    return TRACKS.find((t) => t.id === this.settings.currentTrackId) ?? TRACKS[0];
  }

  private startCurrentTrack(crossfadeMs = MANUAL_CROSSFADE_MS): void {
    const track = this.getCurrentTrack();
    if (track.type === 'procedural' || !track.src) {
      this.fadeOutActiveFile(crossfadeMs);
      this.startBaroqueLoop();
      return;
    }

    this.stopBaroqueLoop(true, crossfadeMs / 1000);
    this.startFileTrack(track, crossfadeMs);
  }

  private startFileTrack(track: TrackInfo, crossfadeMs: number): void {
    if (typeof Audio === 'undefined' || !track.src) {
      this.startBaroqueLoop();
      return;
    }

    // If same track is already active and loaded, just resume & fade in
    if (this.activeFileNode && this.activeFileNode.trackId === track.id) {
      const node = this.activeFileNode;
      const p = node.audio.play();
      if (p) {
        p.then(() => {
          const target = node.useWebAudio ? 1 : this.getEffectiveMusicVolume();
          this.fadeActiveFileTo(target, crossfadeMs * 0.6);
        }).catch(() => {
          // Will retry on next user interaction or fall back
        });
      }
      return;
    }

    this.fadeOutActiveFile(crossfadeMs);

    const audio = new Audio(track.src);
    audio.crossOrigin = 'anonymous';
    audio.preload = 'auto';
    audio.loop = true;

    let source: MediaElementAudioSourceNode | null = null;
    let gainNode: GainNode | null = null;
    let useWebAudio = false;

    const ctx = this.ensureContext();
    if (ctx && this.musicFilter) {
      try {
        source = ctx.createMediaElementSource(audio);
        gainNode = ctx.createGain();
        gainNode.gain.value = 0;
        source.connect(gainNode);
        gainNode.connect(this.musicFilter);
        audio.volume = 1;
        useWebAudio = true;
      } catch {
        // Graceful fallback to direct HTMLAudioElement volume if createMediaElementSource throws
        source = null;
        gainNode = null;
        useWebAudio = false;
        audio.volume = 0;
      }
    } else {
      audio.volume = 0;
    }

    const node: FileTrackNode = {
      audio,
      trackId: track.id,
      source,
      gainNode,
      useWebAudio,
      currentGain: 0,
    };

    audio.addEventListener('error', () => {
      if (this.activeFileNode === node && this.musicPlaying) {
        this.teardownFileNode(node);
        this.activeFileNode = null;
        this.startBaroqueLoop();
      }
    });

    this.activeFileNode = node;

    const p = audio.play();
    if (p) {
      p.then(() => {
        if (this.activeFileNode === node && this.musicPlaying) {
          const target = node.useWebAudio ? 1 : this.getEffectiveMusicVolume();
          this.fadeActiveFileTo(target, crossfadeMs);
        }
      }).catch(() => {
        if (this.activeFileNode === node && this.musicPlaying) {
          this.teardownFileNode(node);
          this.activeFileNode = null;
          this.startBaroqueLoop();
        }
      });
    }
  }

  private cancelActiveFade(): void {
    if (this.activeFade.rafId !== null) {
      cancelAnimationFrame(this.activeFade.rafId);
      this.activeFade.rafId = null;
    }
  }

  private setNodeGain(node: FileTrackNode, value: number): void {
    const clamped = clamp01(value);
    node.currentGain = clamped;
    if (node.useWebAudio && node.gainNode && this.ctx) {
      node.gainNode.gain.setValueAtTime(clamped, this.ctx.currentTime);
    } else {
      node.audio.volume = clamped;
    }
  }

  private fadeActiveFileTo(targetVolume: number, durationMs: number): void {
    const node = this.activeFileNode;
    if (!node) return;

    this.cancelActiveFade();
    const startVolume = node.currentGain;
    const target = clamp01(targetVolume);
    this.activeFade.target = target;

    if (durationMs <= 0 || Math.abs(target - startVolume) < 0.005) {
      this.setNodeGain(node, target);
      return;
    }

    const startTime = performance.now();
    const step = (now: number): void => {
      if (this.activeFileNode !== node) {
        this.activeFade.rafId = null;
        return;
      }
      const ratio = Math.min(1, (now - startTime) / durationMs);
      // Equal-power sine fade-in curve
      const eased = equalPowerIn(ratio);
      this.setNodeGain(node, startVolume + (target - startVolume) * eased);

      if (ratio < 1) {
        this.activeFade.rafId = requestAnimationFrame(step);
      } else {
        this.activeFade.rafId = null;
      }
    };

    this.activeFade.rafId = requestAnimationFrame(step);
  }

  private fadeOutActiveFile(durationMs: number): void {
    const node = this.activeFileNode;
    if (!node) return;

    this.cancelActiveFade();
    this.activeFileNode = null;

    const startVolume = node.currentGain;
    if (startVolume <= 0.005 || node.audio.paused) {
      this.teardownFileNode(node);
      return;
    }

    this.fadingOutNodes.add(node);
    const startTime = performance.now();

    const step = (now: number): void => {
      const ratio = Math.min(1, (now - startTime) / Math.max(100, durationMs));
      // Equal-power cosine fade-out curve
      const level = startVolume * equalPowerOut(ratio);
      this.setNodeGain(node, level);

      if (ratio < 1 && !node.audio.paused) {
        requestAnimationFrame(step);
      } else {
        this.teardownFileNode(node);
        this.fadingOutNodes.delete(node);
      }
    };

    requestAnimationFrame(step);
  }

  private teardownFileNode(node: FileTrackNode): void {
    try {
      node.audio.pause();
      node.audio.src = '';
    } catch {
      // Ignore media element errors
    }
    try {
      node.source?.disconnect();
      node.gainNode?.disconnect();
    } catch {
      // Ignore disconnect errors
    }
  }

  // ---------------------------------------------------------------------------
  // Internals: Procedural Baroque Chamber Engine (Lookahead Scheduler + 3 Voices)
  // ---------------------------------------------------------------------------

  private startBaroqueLoop(): void {
    if (this.baroqueTimer !== null) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.musicDuckGain) return;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }

    // Dedicated chamber sub-bus routed into musicDuckGain -> musicGain -> compressor
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0.0001, ctx.currentTime);
    bus.gain.linearRampToValueAtTime(0.58, ctx.currentTime + 1.1);

    const busFilter = ctx.createBiquadFilter();
    busFilter.type = 'lowpass';
    busFilter.frequency.value = 2100;
    busFilter.Q.value = 0.65;

    // Warm darkened feedback delay (340ms, LP 1400Hz)
    const delay = ctx.createDelay(1.0);
    delay.delayTime.value = 0.34;
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 1400;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.28;
    const delayWet = ctx.createGain();
    delayWet.gain.value = 0.22;

    bus.connect(busFilter);
    busFilter.connect(this.musicDuckGain);
    busFilter.connect(delay);
    delay.connect(delayFilter);
    delayFilter.connect(feedback);
    feedback.connect(delay);
    delayFilter.connect(delayWet);
    delayWet.connect(this.musicDuckGain);

    // Send chamber mix into shared ConvolverNode reverb
    if (this.reverbSend) {
      const chamberReverb = ctx.createGain();
      chamberReverb.gain.value = 0.36;
      busFilter.connect(chamberReverb);
      chamberReverb.connect(this.reverbSend);
    }

    this.baroqueGain = bus;
    this.baroqueNextTime = ctx.currentTime + 0.06;

    const tick = (): void => {
      if (!this.ctx || !this.baroqueGain) return;
      const horizon = this.ctx.currentTime + BAROQUE_LOOKAHEAD_SEC;
      while (this.baroqueNextTime < horizon) {
        this.scheduleBaroqueStep(this.ctx, this.baroqueGain, this.baroqueNextTime);
        this.baroqueNextTime += BAROQUE_STEP_SEC;
      }
    };

    tick();
    this.baroqueTimer = window.setInterval(tick, BAROQUE_SCHEDULER_INTERVAL_MS);
  }

  private scheduleBaroqueStep(ctx: AudioContext, dest: AudioNode, time: number): void {
    const section = BAROQUE_SECTIONS[this.baroqueSectionIdx % BAROQUE_SECTIONS.length];
    const chord = section.chords[this.baroqueChordIdx % section.chords.length];
    const posInBar = this.baroqueStep % 8;

    // 1. Cello / Bass (pan: -0.1) on beats 1 and 5
    if (posInBar === 0 || posInBar === 4) {
      const dur = posInBar === 0 ? 1.85 : 1.55;
      this.playBaroqueCello(ctx, dest, chord.bass, time, dur);
    }

    // 2. Lute / Harpsichord arpeggio (pan: -0.35, humanized timing & velocity)
    const arpPattern = [0, 1, 2, 3, 2, 1, 3, 2];
    const tone = chord.tones[arpPattern[posInBar]];
    const humanTime = time + jitter(-0.012, 0.014);
    const humanGain = (posInBar === 0 ? 0.21 : posInBar === 4 ? 0.17 : 0.14) * jitter(0.88, 1.12);
    this.playBaroqueLute(ctx, dest, tone, Math.max(ctx.currentTime, humanTime), humanGain);

    // 3. Chamber Flute / String counter-melody (pan: +0.3, soft vibrato)
    const melodyNote = chord.melody[posInBar];
    if (melodyNote !== null) {
      this.playBaroqueFlute(ctx, dest, melodyNote, time + jitter(-0.008, 0.012), 1.15);
    }

    // Advance rhythmic state
    this.baroqueStep += 1;
    if (this.baroqueStep % 8 === 0) {
      this.baroqueChordIdx += 1;
      if (this.baroqueChordIdx >= section.chords.length) {
        this.baroqueChordIdx = 0;
        this.baroqueSectionIdx = (this.baroqueSectionIdx + 1) % BAROQUE_SECTIONS.length;
      }
    }
  }

  private stopBaroqueLoop(fadeOut: boolean, fadeSec: number): void {
    if (this.baroqueTimer !== null) {
      window.clearInterval(this.baroqueTimer);
      this.baroqueTimer = null;
    }

    const bus = this.baroqueGain;
    this.baroqueGain = null;
    if (!bus || !this.ctx) return;

    const now = this.ctx.currentTime;
    if (fadeOut && fadeSec > 0.05) {
      bus.gain.cancelScheduledValues(now);
      bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value), now);
      bus.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
      window.setTimeout(() => {
        try {
          bus.disconnect();
        } catch {
          // Ignore disconnect errors
        }
      }, Math.ceil(fadeSec * 1000) + 80);
    } else {
      try {
        bus.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    }
  }

  private playBaroqueCello(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    startTime: number,
    duration: number,
  ): void {
    const pan = ctx.createStereoPanner();
    pan.pan.value = -0.1;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, startTime);

    const sub = ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(freq, startTime);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, startTime);
    filter.frequency.linearRampToValueAtTime(540, startTime + duration * 0.25);
    filter.frequency.exponentialRampToValueAtTime(240, startTime + duration);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(0.18, startTime + 0.14);
    env.gain.setValueAtTime(0.15, startTime + duration * 0.65);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    const subGain = ctx.createGain();
    subGain.gain.value = 0.55;

    osc.connect(filter);
    sub.connect(subGain);
    subGain.connect(filter);
    filter.connect(env);
    env.connect(pan);
    pan.connect(dest);

    osc.start(startTime);
    sub.start(startTime);
    osc.stop(startTime + duration + 0.05);
    sub.stop(startTime + duration + 0.05);
  }

  private playBaroqueLute(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    startTime: number,
    peakGain: number,
  ): void {
    const pan = ctx.createStereoPanner();
    pan.pan.value = -0.35;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, startTime);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freq * 4.2, startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(280, freq * 1.35), startTime + 0.42);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.72);

    osc.connect(filter);
    filter.connect(env);
    env.connect(pan);
    pan.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + 0.76);
  }

  private playBaroqueFlute(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    startTime: number,
    duration: number,
  ): void {
    const pan = ctx.createStereoPanner();
    pan.pan.value = 0.3;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);

    const overtone = ctx.createOscillator();
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2, startTime);
    const overtoneGain = ctx.createGain();
    overtoneGain.gain.value = 0.1;

    // Soft expressive vibrato
    const vibrato = ctx.createOscillator();
    vibrato.type = 'sine';
    vibrato.frequency.value = 5.2;
    const vibratoGain = ctx.createGain();
    vibratoGain.gain.setValueAtTime(0, startTime);
    vibratoGain.gain.linearRampToValueAtTime(freq * 0.0045, startTime + 0.28);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(0.095, startTime + 0.18);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    vibrato.connect(vibratoGain);
    vibratoGain.connect(osc.frequency);

    osc.connect(env);
    overtone.connect(overtoneGain);
    overtoneGain.connect(env);
    env.connect(pan);
    pan.connect(dest);

    osc.start(startTime);
    overtone.start(startTime);
    vibrato.start(startTime);
    osc.stop(startTime + duration + 0.06);
    overtone.stop(startTime + duration + 0.06);
    vibrato.stop(startTime + duration + 0.06);
  }

  // ---------------------------------------------------------------------------
  // Internals: Evolving 3-Layer Atmospheric Ambience Bed
  // ---------------------------------------------------------------------------

  private syncAmbientPad(): void {
    if (this.settings.ambientSynthEnabled && this.unlocked) {
      this.startAmbientPad();
    } else {
      this.stopAmbientPad();
    }
  }

  private applyAmbientMood(mood: TrackMood): void {
    const graph = this.ambientGraph;
    const ctx = this.ctx;
    if (!graph || !ctx) return;

    const now = ctx.currentTime;
    if (mood === 'war') {
      // Darker tension drone
      graph.roomFilter.frequency.setTargetAtTime(185, now, 1.4);
      graph.droneFilter.frequency.setTargetAtTime(165, now, 1.4);
      graph.droneOscs[2]?.frequency.setTargetAtTime(138.59, now, 1.8); // C#3 subtle tension
    } else {
      // Warm courtly air
      graph.roomFilter.frequency.setTargetAtTime(250, now, 1.4);
      graph.droneFilter.frequency.setTargetAtTime(220, now, 1.4);
      graph.droneOscs[2]?.frequency.setTargetAtTime(146.83, now, 1.8); // D3 pure fifth/octave
    }
  }

  private startAmbientPad(): void {
    if (this.ambientGraph) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.ambientGain) return;

    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0.0001, ctx.currentTime);
    bus.gain.linearRampToValueAtTime(1.0, ctx.currentTime + 1.8);
    bus.connect(this.ambientGain);

    // Subtle send to shared ConvolverNode reverb
    const reverbTap = ctx.createGain();
    reverbTap.gain.value = 0.25;
    bus.connect(reverbTap);
    if (this.reverbSend) {
      reverbTap.connect(this.reverbSend);
    }

    // Layer 1: Warm room tone (pink noise lowpassed 180-260Hz)
    const roomSource = ctx.createBufferSource();
    roomSource.buffer = this.getPinkNoiseBuffer(ctx);
    roomSource.loop = true;

    const roomFilter = ctx.createBiquadFilter();
    roomFilter.type = 'lowpass';
    roomFilter.frequency.value = this.currentMood === 'war' ? 185 : 245;

    const roomGain = ctx.createGain();
    roomGain.gain.value = 0.26;

    roomSource.connect(roomFilter);
    roomFilter.connect(roomGain);
    roomGain.connect(bus);

    // Layer 2: Soft maritime wind (filtered noise with slow LFO-modulated bandpass 280-620Hz + pan LFO)
    const windSource = ctx.createBufferSource();
    windSource.buffer = this.getPinkNoiseBuffer(ctx);
    windSource.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 450;
    windFilter.Q.value = 1.4;

    const windFilterLfo = ctx.createOscillator();
    windFilterLfo.type = 'sine';
    windFilterLfo.frequency.value = 0.055; // ~18s cycle
    const windFilterLfoDepth = ctx.createGain();
    windFilterLfoDepth.gain.value = 170; // sweeps 280Hz..620Hz
    windFilterLfo.connect(windFilterLfoDepth);
    windFilterLfoDepth.connect(windFilter.frequency);

    const windPan = ctx.createStereoPanner();
    const windPanLfo = ctx.createOscillator();
    windPanLfo.type = 'sine';
    windPanLfo.frequency.value = 0.04; // gentle drift
    const windPanDepth = ctx.createGain();
    windPanDepth.gain.value = 0.45;
    windPanLfo.connect(windPanDepth);
    windPanDepth.connect(windPan.pan);

    const windGain = ctx.createGain();
    windGain.gain.value = 0.2;

    windSource.connect(windFilter);
    windFilter.connect(windPan);
    windPan.connect(windGain);
    windGain.connect(bus);

    // Layer 3: Subtle breathing fifths harmonic bed (D2 / A2 / D3, LP 220Hz, slow LFO amplitude)
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = this.currentMood === 'war' ? 165 : 220;

    const droneAmpGain = ctx.createGain();
    droneAmpGain.gain.value = 0.22;

    const droneLfo = ctx.createOscillator();
    droneLfo.type = 'sine';
    droneLfo.frequency.value = 0.07; // slow breathing swell
    const droneLfoDepth = ctx.createGain();
    droneLfoDepth.gain.value = 0.08;
    droneLfo.connect(droneLfoDepth);
    droneLfoDepth.connect(droneAmpGain.gain);

    const oscD2 = ctx.createOscillator();
    oscD2.type = 'sine';
    oscD2.frequency.value = 73.42; // D2

    const oscA2 = ctx.createOscillator();
    oscA2.type = 'triangle';
    oscA2.frequency.value = 110.0; // A2

    const oscD3 = ctx.createOscillator();
    oscD3.type = 'sine';
    oscD3.frequency.value = this.currentMood === 'war' ? 138.59 : 146.83; // D3 (or subtle C#3 war tension)

    const oscD3Gain = ctx.createGain();
    oscD3Gain.gain.value = 0.35;

    oscD2.connect(droneFilter);
    oscA2.connect(droneFilter);
    oscD3.connect(oscD3Gain);
    oscD3Gain.connect(droneFilter);
    droneFilter.connect(droneAmpGain);
    droneAmpGain.connect(bus);

    const now = ctx.currentTime;
    roomSource.start(now);
    windSource.start(now);
    windFilterLfo.start(now);
    windPanLfo.start(now);
    droneLfo.start(now);
    oscD2.start(now);
    oscA2.start(now);
    oscD3.start(now);

    this.ambientGraph = {
      bus,
      roomSource,
      roomFilter,
      windSource,
      windFilter,
      windPan,
      windFilterLfo,
      windPanLfo,
      droneOscs: [oscD2, oscA2, oscD3],
      droneFilter,
      droneAmpGain,
      droneLfo,
      reverbTap,
      cleanupNodes: [
        roomGain,
        windFilterLfoDepth,
        windPanDepth,
        windGain,
        droneLfoDepth,
        oscD3Gain,
      ],
    };

    this.applyVolumes();
  }

  private stopAmbientPad(): void {
    const graph = this.ambientGraph;
    if (!graph) return;
    this.ambientGraph = null;

    const stoppable = [
      graph.roomSource,
      graph.windSource,
      graph.windFilterLfo,
      graph.windPanLfo,
      graph.droneLfo,
      ...graph.droneOscs,
    ];

    for (const node of stoppable) {
      try {
        node.stop();
        node.disconnect();
      } catch {
        // Ignore already stopped sources
      }
    }

    const disconnectable = [
      graph.bus,
      graph.roomFilter,
      graph.windFilter,
      graph.windPan,
      graph.droneFilter,
      graph.droneAmpGain,
      graph.reverbTap,
      ...graph.cleanupNodes,
    ];

    for (const node of disconnectable) {
      try {
        node.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    }
  }
}

export const audioEngine = new AudioEngine();
