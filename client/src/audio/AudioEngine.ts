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
}

interface ActiveMusicFade {
  rafId: number | null;
  target: number;
}

interface AudioWindow extends Window {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
}

const STORAGE_KEY = 'pax_audio_settings';
const SFX_THROTTLE_MS = 40;
const CROSSFADE_MS = 1200;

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

// Dm - Bb - Gm - A7 - Dm - C - F - A7
const BAROQUE_PROGRESSION: readonly ChordDef[] = [
  { bass: 146.83, tones: [293.66, 349.23, 440.0, 587.33] }, // Dm
  { bass: 116.54, tones: [233.08, 293.66, 349.23, 466.16] }, // Bb
  { bass: 98.0, tones: [196.0, 233.08, 293.66, 392.0] }, // Gm
  { bass: 110.0, tones: [220.0, 277.18, 329.63, 392.0] }, // A7
  { bass: 146.83, tones: [293.66, 349.23, 440.0, 523.25] }, // Dm
  { bass: 130.81, tones: [261.63, 329.63, 392.0, 523.25] }, // C
  { bass: 174.61, tones: [261.63, 349.23, 440.0, 523.25] }, // F
  { bass: 110.0, tones: [220.0, 277.18, 329.63, 392.0] }, // A7
];

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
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

  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;

  private sfxBuffers = new Map<FileSfxName, AudioBuffer>();
  private sfxLoadPromises = new Map<FileSfxName, Promise<AudioBuffer | null>>();
  private sfxFailed = new Set<FileSfxName>();
  private sfxHtmlPool = new Map<FileSfxName, HTMLAudioElement>();
  private noiseBuffer: AudioBuffer | null = null;
  private lastSfxTime = new Map<SfxName, number>();

  private activeFileAudio: HTMLAudioElement | null = null;
  private activeFileTrackId: string | null = null;
  private activeFade: ActiveMusicFade = { rafId: null, target: 0 };
  private fadingOutAudios = new Set<HTMLAudioElement>();

  private baroqueTimer: number | null = null;
  private baroqueGain: GainNode | null = null;
  private baroqueStep = 0;

  private ambientOscA: OscillatorNode | null = null;
  private ambientOscB: OscillatorNode | null = null;
  private ambientRunning = false;

  private unlockHandler: (() => void) | null = null;
  private preloadStarted = false;
  private currentMood: TrackMood | null = null;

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
      this.startCurrentTrack();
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

    const gainScale = clamp01(volumeScale);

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
        this.saveSettings();
      }
    }

    this.musicPlaying = true;
    this.unlock();
    this.startCurrentTrack();
    this.emit();
  }

  pauseMusic(): void {
    if (!this.musicPlaying) return;
    this.musicPlaying = false;
    this.fadeOutActiveFile();
    this.stopBaroqueLoop(true);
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
    this.saveSettings();

    if (autoPlay) {
      this.musicPlaying = true;
      this.unlock();
      if (changed || (!this.activeFileAudio && this.baroqueTimer === null)) {
        this.startCurrentTrack();
      }
    } else if (changed && this.musicPlaying) {
      this.startCurrentTrack();
    }

    this.emit();
  }

  nextTrack(): void {
    const idx = TRACKS.findIndex((t) => t.id === this.settings.currentTrackId);
    const next = TRACKS[(idx + 1 + TRACKS.length) % TRACKS.length];
    this.selectTrack(next.id, this.musicPlaying || true);
  }

  prevTrack(): void {
    const idx = TRACKS.findIndex((t) => t.id === this.settings.currentTrackId);
    const prev = TRACKS[(idx - 1 + TRACKS.length) % TRACKS.length];
    this.selectTrack(prev.id, this.musicPlaying || true);
  }

  setMood(mood: TrackMood): void {
    if (this.currentMood === mood && this.musicPlaying) return;
    this.currentMood = mood;

    const current = this.getCurrentTrack();
    if (current.mood === mood) {
      return;
    }

    const matching = TRACKS.find((t) => t.mood === mood);
    if (!matching) return;

    this.settings.currentTrackId = matching.id;
    this.saveSettings();

    if (this.musicPlaying) {
      this.startCurrentTrack();
    }

    this.emit();
  }

  dispose(): void {
    this.removeAutoUnlockListeners();
    this.stopBaroqueLoop(false);
    this.stopAmbientPad();
    this.cancelActiveFade();

    if (this.activeFileAudio) {
      this.activeFileAudio.pause();
      this.activeFileAudio.src = '';
      this.activeFileAudio = null;
    }

    for (const audio of this.fadingOutAudios) {
      audio.pause();
      audio.src = '';
    }
    this.fadingOutAudios.clear();

    this.sfxHtmlPool.clear();
    this.sfxBuffers.clear();
    this.sfxLoadPromises.clear();
    this.listeners.clear();

    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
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
  // Internals: Web Audio Graph & Volumes
  // ---------------------------------------------------------------------------

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = getAudioContextConstructor();
    if (!Ctor) return null;

    const ctx = new Ctor();
    const masterGain = ctx.createGain();
    const sfxGain = ctx.createGain();
    const musicGain = ctx.createGain();
    const ambientGain = ctx.createGain();

    sfxGain.connect(masterGain);
    musicGain.connect(masterGain);
    ambientGain.connect(masterGain);
    masterGain.connect(ctx.destination);

    this.ctx = ctx;
    this.masterGain = masterGain;
    this.sfxGain = sfxGain;
    this.musicGain = musicGain;
    this.ambientGain = ambientGain;

    this.applyVolumes();
    return ctx;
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
        ? this.settings.musicVolume * 0.22
        : 0;
      this.ambientGain.gain.setTargetAtTime(targetAmbient, now, 0.15);
    }

    if (this.activeFileAudio && this.activeFade.rafId === null) {
      this.activeFileAudio.volume = this.getEffectiveMusicVolume();
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 1.5);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  // ---------------------------------------------------------------------------
  // Internals: File SFX Loading & Playback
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

  private playFileSfx(name: FileSfxName, ctx: AudioContext, gainScale: number): void {
    const buffer = this.sfxBuffers.get(name);
    if (buffer && this.sfxGain) {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.value = gainScale;
      source.connect(gain);
      gain.connect(this.sfxGain);
      source.start(0);
      return;
    }

    // Kick off decoding for next playback; try HTMLAudioElement pool or synth now
    if (!this.sfxFailed.has(name)) {
      void this.loadSfxBuffer(name);
    }

    if (this.tryHtmlAudioFallback(name, gainScale)) {
      return;
    }

    this.playFileSfxSynthFallback(name, ctx, gainScale);
  }

  private tryHtmlAudioFallback(name: FileSfxName, gainScale: number): boolean {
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
    switch (name) {
      case 'click':
        this.synthClick(ctx, gainScale, 820, 0.045);
        break;
      case 'clickSecondary':
        this.synthClick(ctx, gainScale, 600, 0.055);
        break;
      case 'armySelect':
        this.synthClick(ctx, gainScale, 420, 0.09);
        break;
      case 'armyMove':
        this.synthNoiseBurst(ctx, gainScale * 0.45, 500, 0.14);
        break;
      case 'build':
        this.synthTone(ctx, 'triangle', 260, 180, 0.14, gainScale * 0.35);
        this.synthNoiseBurst(ctx, gainScale * 0.35, 900, 0.08);
        break;
      case 'battle':
        this.playSynthSfx('cannon', ctx, gainScale * 0.8);
        break;
      case 'advantage':
        this.playSynthSfx('fanfare', ctx, gainScale * 0.7);
        break;
    }
  }

  // ---------------------------------------------------------------------------
  // Internals: Procedural SFX Synthesizer
  // ---------------------------------------------------------------------------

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
        this.synthBell(ctx, 1318.5, 0.22, gainScale * 0.22, t);
        this.synthBell(ctx, 1975.5, 0.32, gainScale * 0.16, t + 0.045);
        break;
      }
      case 'panelOpen': {
        this.synthSwoosh(ctx, 420, 1100, 0.11, gainScale * 0.18);
        this.synthClick(ctx, gainScale * 0.35, 640, 0.035);
        break;
      }
      case 'panelClose': {
        this.synthSwoosh(ctx, 980, 340, 0.1, gainScale * 0.16);
        this.synthClick(ctx, gainScale * 0.3, 460, 0.035);
        break;
      }
      case 'cannon': {
        // Low thump
        this.synthTone(ctx, 'sine', 120, 36, 0.42, gainScale * 0.55, t);
        // Filtered noise boom
        const noise = ctx.createBufferSource();
        noise.buffer = this.getNoiseBuffer(ctx);
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(680, t);
        filter.frequency.exponentialRampToValueAtTime(90, t + 0.55);
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.001, t);
        env.gain.linearRampToValueAtTime(gainScale * 0.55, t + 0.012);
        env.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
        noise.connect(filter);
        filter.connect(env);
        env.connect(dest);
        noise.start(t);
        noise.stop(t + 0.68);
        break;
      }
      case 'fanfare': {
        // Noble brass fifth chord (D4 - A4 - D5)
        const notes = [293.66, 440.0, 587.33];
        notes.forEach((freq, i) => {
          const start = t + i * 0.065;
          const osc = ctx.createOscillator();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(freq, start);

          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(420, start);
          filter.frequency.linearRampToValueAtTime(1650, start + 0.14);
          filter.frequency.exponentialRampToValueAtTime(620, start + 0.72);

          const env = ctx.createGain();
          env.gain.setValueAtTime(0.0001, start);
          env.gain.linearRampToValueAtTime(gainScale * 0.18, start + 0.06);
          env.gain.exponentialRampToValueAtTime(0.0001, start + 0.78);

          osc.connect(filter);
          filter.connect(env);
          env.connect(dest);
          osc.start(start);
          osc.stop(start + 0.8);
        });
        break;
      }
      case 'straitToll': {
        // Distant ship bell harmonic
        this.synthBell(ctx, 523.25, 1.35, gainScale * 0.18, t);
        this.synthBell(ctx, 1046.5, 0.9, gainScale * 0.09, t);
        this.synthBell(ctx, 1567.98, 0.6, gainScale * 0.05, t);
        break;
      }
      case 'tickSpeed': {
        this.synthClick(ctx, gainScale * 0.55, 1180, 0.025);
        this.synthTone(ctx, 'triangle', 760, 520, 0.03, gainScale * 0.12, t + 0.015);
        break;
      }
      case 'pause': {
        this.synthTone(ctx, 'sine', 392.0, 293.66, 0.24, gainScale * 0.22, t);
        this.synthTone(ctx, 'triangle', 196.0, 146.83, 0.26, gainScale * 0.12, t);
        break;
      }
      case 'save': {
        this.synthBell(ctx, 523.25, 0.28, gainScale * 0.16, t);
        this.synthBell(ctx, 659.25, 0.34, gainScale * 0.16, t + 0.07);
        this.synthBell(ctx, 783.99, 0.44, gainScale * 0.18, t + 0.14);
        break;
      }
      case 'load': {
        this.synthBell(ctx, 783.99, 0.28, gainScale * 0.15, t);
        this.synthBell(ctx, 659.25, 0.32, gainScale * 0.15, t + 0.07);
        this.synthBell(ctx, 523.25, 0.42, gainScale * 0.17, t + 0.14);
        break;
      }
      case 'error': {
        this.synthTone(ctx, 'triangle', 175, 110, 0.16, gainScale * 0.3, t);
        this.synthTone(ctx, 'sine', 130, 88, 0.18, gainScale * 0.22, t + 0.06);
        break;
      }
      case 'chat': {
        this.synthBell(ctx, 1046.5, 0.18, gainScale * 0.15, t);
        this.synthSwoosh(ctx, 1800, 2600, 0.05, gainScale * 0.06);
        break;
      }
      case 'notification': {
        this.synthBell(ctx, 659.25, 0.38, gainScale * 0.18, t);
        this.synthBell(ctx, 880.0, 0.52, gainScale * 0.18, t + 0.11);
        break;
      }
    }
  }

  private synthClick(ctx: AudioContext, gainScale: number, freq: number, duration: number): void {
    const dest = this.sfxGain;
    if (!dest) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(120, freq * 0.45), t + duration);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, t);
    env.gain.linearRampToValueAtTime(gainScale * 0.22, t + 0.004);
    env.gain.exponentialRampToValueAtTime(0.001, t + duration);

    osc.connect(env);
    env.connect(dest);
    osc.start(t);
    osc.stop(t + duration + 0.01);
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
    env.gain.linearRampToValueAtTime(Math.max(0.001, peakGain), startTime + 0.01);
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
  ): void {
    const dest = this.sfxGain;
    if (!dest) return;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);

    const overtone = ctx.createOscillator();
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2.003, startTime);

    const overtoneGain = ctx.createGain();
    overtoneGain.gain.value = 0.25;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(Math.max(0.001, peakGain), startTime + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(env);
    overtone.connect(overtoneGain);
    overtoneGain.connect(env);
    env.connect(dest);

    osc.start(startTime);
    overtone.start(startTime);
    osc.stop(startTime + duration + 0.02);
    overtone.stop(startTime + duration + 0.02);
  }

  private synthSwoosh(
    ctx: AudioContext,
    startFreq: number,
    endFreq: number,
    duration: number,
    peakGain: number,
  ): void {
    const dest = this.sfxGain;
    if (!dest) return;
    const t = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.6;
    filter.frequency.setValueAtTime(startFreq, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, endFreq), t + duration);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(Math.max(0.001, peakGain), t + duration * 0.35);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    noise.connect(filter);
    filter.connect(env);
    env.connect(dest);
    noise.start(t);
    noise.stop(t + duration + 0.02);
  }

  private synthNoiseBurst(
    ctx: AudioContext,
    peakGain: number,
    cutoff: number,
    duration: number,
  ): void {
    const dest = this.sfxGain;
    if (!dest) return;
    const t = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, t);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(Math.max(0.001, peakGain), t + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    noise.connect(filter);
    filter.connect(env);
    env.connect(dest);
    noise.start(t);
    noise.stop(t + duration + 0.02);
  }

  // ---------------------------------------------------------------------------
  // Internals: Music Engine (File Tracks + Crossfade)
  // ---------------------------------------------------------------------------

  private getCurrentTrack(): TrackInfo {
    return TRACKS.find((t) => t.id === this.settings.currentTrackId) ?? TRACKS[0];
  }

  private startCurrentTrack(): void {
    const track = this.getCurrentTrack();
    if (track.type === 'procedural' || !track.src) {
      this.fadeOutActiveFile();
      this.startBaroqueLoop();
      return;
    }

    this.stopBaroqueLoop(true);
    this.startFileTrack(track);
  }

  private startFileTrack(track: TrackInfo): void {
    if (typeof Audio === 'undefined' || !track.src) {
      this.startBaroqueLoop();
      return;
    }

    // If same track is already active and loaded, just resume & fade in
    if (this.activeFileAudio && this.activeFileTrackId === track.id) {
      const p = this.activeFileAudio.play();
      if (p) {
        p.then(() => {
          this.fadeActiveFileTo(this.getEffectiveMusicVolume(), CROSSFADE_MS * 0.6);
        }).catch(() => {
          // Will retry on next user interaction or fall back
        });
      }
      return;
    }

    this.fadeOutActiveFile();

    const audio = new Audio(track.src);
    audio.preload = 'auto';
    audio.loop = true;
    audio.volume = 0;

    audio.addEventListener('error', () => {
      if (this.activeFileAudio === audio && this.musicPlaying) {
        this.activeFileAudio = null;
        this.activeFileTrackId = null;
        this.startBaroqueLoop();
      }
    });

    this.activeFileAudio = audio;
    this.activeFileTrackId = track.id;

    const p = audio.play();
    if (p) {
      p.then(() => {
        if (this.activeFileAudio === audio && this.musicPlaying) {
          this.fadeActiveFileTo(this.getEffectiveMusicVolume(), CROSSFADE_MS);
        }
      }).catch(() => {
        if (this.activeFileAudio === audio && this.musicPlaying) {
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

  private fadeActiveFileTo(targetVolume: number, durationMs: number): void {
    const audio = this.activeFileAudio;
    if (!audio) return;

    this.cancelActiveFade();
    const startVolume = audio.volume;
    const target = clamp01(targetVolume);
    this.activeFade.target = target;

    if (durationMs <= 0 || Math.abs(target - startVolume) < 0.005) {
      audio.volume = target;
      return;
    }

    const startTime = performance.now();
    const step = (now: number): void => {
      if (this.activeFileAudio !== audio) {
        this.activeFade.rafId = null;
        return;
      }
      const elapsed = now - startTime;
      const ratio = Math.min(1, elapsed / durationMs);
      const eased = 1 - (1 - ratio) * (1 - ratio);
      audio.volume = clamp01(startVolume + (target - startVolume) * eased);

      if (ratio < 1) {
        this.activeFade.rafId = requestAnimationFrame(step);
      } else {
        this.activeFade.rafId = null;
      }
    };

    this.activeFade.rafId = requestAnimationFrame(step);
  }

  private fadeOutActiveFile(): void {
    const audio = this.activeFileAudio;
    if (!audio) return;

    this.cancelActiveFade();
    this.activeFileAudio = null;
    this.activeFileTrackId = null;

    const startVolume = audio.volume;
    if (startVolume <= 0.005 || audio.paused) {
      audio.pause();
      return;
    }

    this.fadingOutAudios.add(audio);
    const startTime = performance.now();
    const durationMs = CROSSFADE_MS * 0.85;

    const step = (now: number): void => {
      const ratio = Math.min(1, (now - startTime) / durationMs);
      audio.volume = clamp01(startVolume * (1 - ratio));
      if (ratio < 1 && !audio.paused) {
        requestAnimationFrame(step);
      } else {
        audio.pause();
        this.fadingOutAudios.delete(audio);
      }
    };

    requestAnimationFrame(step);
  }

  // ---------------------------------------------------------------------------
  // Internals: Procedural Baroque Chamber Loop
  // ---------------------------------------------------------------------------

  private startBaroqueLoop(): void {
    if (this.baroqueTimer !== null) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.musicGain) return;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }

    // Create dedicated sub-bus with lowpass filter + gentle stereo-like feedback delay
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0.001, ctx.currentTime);
    bus.gain.linearRampToValueAtTime(0.55, ctx.currentTime + 0.9);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1850;
    filter.Q.value = 0.7;

    const delay = ctx.createDelay(1.0);
    delay.delayTime.value = 0.34;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.28;
    const wet = ctx.createGain();
    wet.gain.value = 0.24;

    bus.connect(filter);
    filter.connect(this.musicGain);
    filter.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(wet);
    wet.connect(this.musicGain);

    this.baroqueGain = bus;

    const stepMs = 430; // ~70 BPM eighth-note baroque pulse
    const scheduleNote = (): void => {
      if (!this.ctx || !this.baroqueGain) return;
      const t = this.ctx.currentTime;
      const chordIdx = Math.floor(this.baroqueStep / 8) % BAROQUE_PROGRESSION.length;
      const posInBar = this.baroqueStep % 8;
      const chord = BAROQUE_PROGRESSION[chordIdx];

      // Warm sustained bass string on beat 1 and beat 5
      if (posInBar === 0 || posInBar === 4) {
        this.playBaroqueBass(this.ctx, this.baroqueGain, chord.bass, t, 1.9);
      }

      // Gentle harpsichord/lute arpeggio pattern
      const arpPattern = [0, 1, 2, 3, 2, 1, 3, 2];
      const tone = chord.tones[arpPattern[posInBar]];
      this.playBaroquePluck(
        this.ctx,
        this.baroqueGain,
        tone,
        t,
        posInBar === 0 ? 0.24 : 0.17,
      );

      // Subtle sustained upper string pad on bar start
      if (posInBar === 0) {
        this.playBaroquePad(this.ctx, this.baroqueGain, chord.tones[2], t, 3.2);
      }

      this.baroqueStep += 1;
    };

    scheduleNote();
    this.baroqueTimer = window.setInterval(scheduleNote, stepMs);
  }

  private stopBaroqueLoop(fadeOut: boolean): void {
    if (this.baroqueTimer !== null) {
      window.clearInterval(this.baroqueTimer);
      this.baroqueTimer = null;
    }

    const bus = this.baroqueGain;
    this.baroqueGain = null;
    if (!bus || !this.ctx) return;

    const now = this.ctx.currentTime;
    if (fadeOut) {
      bus.gain.cancelScheduledValues(now);
      bus.gain.setValueAtTime(Math.max(0.001, bus.gain.value), now);
      bus.gain.linearRampToValueAtTime(0.0001, now + 0.65);
      window.setTimeout(() => {
        bus.disconnect();
      }, 720);
    } else {
      bus.disconnect();
    }
  }

  private playBaroqueBass(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    startTime: number,
    duration: number,
  ): void {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, startTime);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(0.24, startTime + 0.08);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(env);
    env.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.05);
  }

  private playBaroquePluck(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    startTime: number,
    peakGain: number,
  ): void {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, startTime);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freq * 4.5, startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(300, freq * 1.4), startTime + 0.45);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.72);

    osc.connect(filter);
    filter.connect(env);
    env.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + 0.75);
  }

  private playBaroquePad(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    startTime: number,
    duration: number,
  ): void {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(0.09, startTime + 0.6);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(env);
    env.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.05);
  }

  // ---------------------------------------------------------------------------
  // Internals: Optional Subtle Ambient Pad
  // ---------------------------------------------------------------------------

  private syncAmbientPad(): void {
    if (this.settings.ambientSynthEnabled && this.unlocked) {
      this.startAmbientPad();
    } else {
      this.stopAmbientPad();
    }
  }

  private startAmbientPad(): void {
    if (this.ambientRunning) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.ambientGain) return;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 260;

    const oscA = ctx.createOscillator();
    oscA.type = 'sine';
    oscA.frequency.value = 73.42; // D2

    const oscB = ctx.createOscillator();
    oscB.type = 'triangle';
    oscB.frequency.value = 110.0; // A2

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(this.ambientGain);

    oscA.start();
    oscB.start();

    this.ambientOscA = oscA;
    this.ambientOscB = oscB;
    this.ambientRunning = true;
    this.applyVolumes();
  }

  private stopAmbientPad(): void {
    if (!this.ambientRunning) return;
    try {
      this.ambientOscA?.stop();
      this.ambientOscB?.stop();
      this.ambientOscA?.disconnect();
      this.ambientOscB?.disconnect();
    } catch {
      // Ignore already stopped oscillators
    }
    this.ambientOscA = null;
    this.ambientOscB = null;
    this.ambientRunning = false;
  }
}

export const audioEngine = new AudioEngine();
