export type BgmTrackId = 'lobby' | 'factory' | 'finale';

export type SfxId =
  | 'tap'
  | 'invalid'
  | 'confirm'
  | 'step'
  | 'laser'
  | 'reboot'
  | 'flag'
  | 'repair'
  | 'roulette'
  | 'turnArrive'
  | 'actionRequired'
  | 'reward'
  | 'finale';

interface ActiveBgmSource {
  trackId: BgmTrackId;
  source: AudioBufferSourceNode;
  gain: GainNode;
}

const MUTE_KEY = 'roborally.audio.muted';

class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;

  private muted = false;
  private isPhoneMode = false;
  private manifestTracks: Record<string, string> = {};
  private manifestLoaded = false;

  // 4-point BGM overlap prevention
  private loadingBgmId: BgmTrackId | null = null;
  private activeBgmId: BgmTrackId | null = null;
  private bgmGeneration = 0;
  private activeBgmSources = new Set<ActiveBgmSource>();
  private pendingStartTimer: ReturnType<typeof setTimeout> | null = null;
  private duckTimer: ReturnType<typeof setTimeout> | null = null;
  private bufferCache = new Map<BgmTrackId, AudioBuffer>();

  constructor() {
    if (typeof window !== 'undefined') {
      this.muted = localStorage.getItem(MUTE_KEY) === '1';
    }
  }

  setPhoneMode(phone: boolean): void {
    this.isPhoneMode = phone;
    if (phone) {
      this.stopBgm(100);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (typeof window !== 'undefined') {
      localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 1, this.ctx.currentTime, 0.04);
    }
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.bgmBus = this.ctx.createGain();
      this.sfxBus = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 1;
      this.bgmBus.gain.value = 0.22;
      this.sfxBus.gain.value = 0.62;
      this.bgmBus.connect(this.masterGain);
      this.sfxBus.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.ctx.addEventListener('statechange', () => {
        if (!this.ctx) return;
        const st = this.ctx.state as string;
        if (st === 'interrupted' || st === 'suspended') {
          void this.ctx.resume().catch(() => {});
        }
      });
    }
    return this.ctx;
  }

  unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended' || (ctx.state as string) === 'interrupted') {
      void ctx.resume().catch(() => {});
    }
  }

  private async ensureManifest(): Promise<void> {
    if (this.manifestLoaded) return;
    this.manifestLoaded = true;
    try {
      const res = await fetch('/audio/manifest.json');
      if (!res.ok) return;
      const data = (await res.json()) as { tracks?: Record<string, string> };
      if (data && typeof data.tracks === 'object' && data.tracks) {
        this.manifestTracks = data.tracks;
      }
    } catch {
      // Fallback cleanly to procedural Web Audio synth
    }
  }

  private async loadOrSynthBgm(trackId: BgmTrackId): Promise<AudioBuffer | null> {
    const cached = this.bufferCache.get(trackId);
    if (cached) return cached;

    await this.ensureManifest();
    const url = this.manifestTracks[trackId];
    const ctx = this.ensureContext();
    if (!ctx) return null;

    if (url) {
      try {
        const res = await fetch(url);
        if (res.ok) {
          const arr = await res.arrayBuffer();
          const decoded = await ctx.decodeAudioData(arr);
          this.bufferCache.set(trackId, decoded);
          return decoded;
        }
      } catch {
        // Fallback cleanly to procedural synth
      }
    }

    const synth = await this.synthBgmLoop(trackId);
    if (synth) this.bufferCache.set(trackId, synth);
    return synth;
  }

  private async synthBgmLoop(trackId: BgmTrackId): Promise<AudioBuffer | null> {
    if (typeof OfflineAudioContext === 'undefined') return null;
    const sampleRate = 22050;
    const duration = trackId === 'factory' ? 6.4 : 8.0;
    const offline = new OfflineAudioContext(1, Math.floor(sampleRate * duration), sampleRate);

    const patterns: Record<BgmTrackId, number[][]> = {
      lobby: [
        [261.63, 329.63, 392.0],
        [220.0, 261.63, 329.63],
        [196.0, 246.94, 293.66],
        [220.0, 261.63, 392.0],
      ],
      factory: [
        [196.0, 293.66, 392.0],
        [220.0, 329.63, 440.0],
        [174.61, 261.63, 349.23],
        [196.0, 246.94, 392.0],
      ],
      finale: [
        [261.63, 329.63, 392.0, 523.25],
        [349.23, 440.0, 523.25, 659.25],
        [392.0, 493.88, 587.33, 783.99],
        [261.63, 329.63, 392.0, 523.25],
      ],
    };

    const chords = patterns[trackId];
    const barDur = duration / chords.length;

    chords.forEach((chord, idx) => {
      const start = idx * barDur;
      chord.forEach((freq, nIdx) => {
        const osc = offline.createOscillator();
        const g = offline.createGain();
        osc.type = trackId === 'factory' && nIdx === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, start);
        const peak = 0.09 / chord.length;
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(peak, start + 0.08);
        g.gain.exponentialRampToValueAtTime(0.001, start + barDur - 0.06);
        osc.connect(g);
        g.connect(offline.destination);
        osc.start(start);
        osc.stop(start + barDur);
      });

      if (trackId === 'factory') {
        const pulse = offline.createOscillator();
        const pg = offline.createGain();
        pulse.type = 'square';
        pulse.frequency.setValueAtTime(chord[0]! / 2, start);
        pg.gain.setValueAtTime(0.0001, start);
        pg.gain.linearRampToValueAtTime(0.018, start + 0.02);
        pg.gain.exponentialRampToValueAtTime(0.0005, start + 0.16);
        pulse.connect(pg);
        pg.connect(offline.destination);
        pulse.start(start);
        pulse.stop(start + 0.2);
      }
    });

    try {
      return await offline.startRendering();
    } catch {
      return null;
    }
  }

  async playBgm(trackId: BgmTrackId, fadeMs = 1000): Promise<void> {
    if (this.isPhoneMode) return;
    if (this.activeBgmId === trackId || this.loadingBgmId === trackId) return;

    const ctx = this.ensureContext();
    if (!ctx || !this.bgmBus) return;

    if (this.pendingStartTimer) {
      clearTimeout(this.pendingStartTimer);
      this.pendingStartTimer = null;
    }

    const gen = ++this.bgmGeneration;
    this.loadingBgmId = trackId;

    const buffer = await this.loadOrSynthBgm(trackId);
    if (gen !== this.bgmGeneration || this.isPhoneMode) {
      if (this.loadingBgmId === trackId) this.loadingBgmId = null;
      return;
    }
    this.loadingBgmId = null;
    if (!buffer) return;

    this.fadeOutAllSources(fadeMs);

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(1.0, ctx.currentTime + fadeMs / 1000);
    src.connect(gain);
    gain.connect(this.bgmBus);
    src.start(0);

    const entry: ActiveBgmSource = { trackId, source: src, gain };
    this.activeBgmSources.add(entry);
    this.activeBgmId = trackId;
    src.onended = () => {
      this.activeBgmSources.delete(entry);
    };
  }

  stopBgm(fadeMs = 400): void {
    this.bgmGeneration += 1;
    this.loadingBgmId = null;
    this.activeBgmId = null;
    if (this.pendingStartTimer) {
      clearTimeout(this.pendingStartTimer);
      this.pendingStartTimer = null;
    }
    this.fadeOutAllSources(fadeMs);
  }

  private fadeOutAllSources(fadeMs: number): void {
    const ctx = this.ctx;
    const sec = Math.max(0.04, fadeMs / 1000);
    for (const entry of Array.from(this.activeBgmSources)) {
      this.activeBgmSources.delete(entry);
      if (ctx) {
        try {
          entry.gain.gain.cancelScheduledValues(ctx.currentTime);
          entry.gain.gain.setValueAtTime(entry.gain.gain.value || 0.001, ctx.currentTime);
          entry.gain.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + sec);
          entry.source.stop(ctx.currentTime + sec + 0.03);
        } catch {
          // Ignore already stopped sources
        }
      }
      setTimeout(() => {
        try {
          entry.source.disconnect();
          entry.gain.disconnect();
        } catch {
          // Already cleaned up
        }
      }, fadeMs + 60);
    }
  }

  private duckBgm(ms = 450): void {
    if (!this.ctx || !this.bgmBus) return;
    if (this.duckTimer) clearTimeout(this.duckTimer);
    this.bgmBus.gain.setTargetAtTime(0.11, this.ctx.currentTime, 0.04);
    this.duckTimer = setTimeout(() => {
      if (this.ctx && this.bgmBus) {
        this.bgmBus.gain.setTargetAtTime(0.22, this.ctx.currentTime, 0.12);
      }
    }, ms);
  }

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus || this.muted) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(volume, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playSfx(id: SfxId): void {
    if (this.muted) return;
    switch (id) {
      case 'tap':
        this.playTone(540, 620, 0.06, 'sine', 0.22);
        break;
      case 'invalid':
        this.playTone(210, 150, 0.14, 'triangle', 0.28);
        break;
      case 'confirm':
        this.playTone(523.25, 523.25, 0.08, 'triangle', 0.24, 0);
        this.playTone(659.25, 659.25, 0.12, 'triangle', 0.24, 0.06);
        break;
      case 'step':
        this.playTone(300, 420, 0.09, 'triangle', 0.22);
        break;
      case 'laser':
        this.duckBgm(320);
        this.playTone(980, 210, 0.2, 'sawtooth', 0.2);
        break;
      case 'reboot':
        this.duckBgm(520);
        this.playTone(360, 110, 0.34, 'sawtooth', 0.26, 0);
        this.playTone(260, 440, 0.24, 'triangle', 0.2, 0.24);
        break;
      case 'flag':
        this.duckBgm(600);
        this.playTone(523.25, 523.25, 0.12, 'triangle', 0.3, 0);
        this.playTone(659.25, 659.25, 0.12, 'triangle', 0.3, 0.09);
        this.playTone(783.99, 783.99, 0.22, 'triangle', 0.32, 0.18);
        break;
      case 'repair':
        this.playTone(440, 660, 0.14, 'sine', 0.22, 0);
        this.playTone(660, 880, 0.18, 'sine', 0.22, 0.1);
        break;
      case 'roulette':
        this.playTone(420, 520, 0.06, 'triangle', 0.2, 0);
        this.playTone(560, 720, 0.09, 'triangle', 0.22, 0.12);
        break;
      case 'turnArrive':
        this.playTone(587.33, 587.33, 0.11, 'sine', 0.32, 0);
        this.playTone(880, 880, 0.2, 'sine', 0.34, 0.1);
        break;
      case 'actionRequired':
        this.playTone(659.25, 659.25, 0.1, 'triangle', 0.28, 0);
        this.playTone(783.99, 783.99, 0.16, 'triangle', 0.28, 0.11);
        break;
      case 'reward':
        this.playTone(523.25, 523.25, 0.1, 'sine', 0.3, 0);
        this.playTone(659.25, 659.25, 0.1, 'sine', 0.3, 0.08);
        this.playTone(1046.5, 1046.5, 0.24, 'sine', 0.3, 0.16);
        break;
      case 'finale':
        this.duckBgm(800);
        this.playTone(523.25, 523.25, 0.16, 'triangle', 0.32, 0);
        this.playTone(659.25, 659.25, 0.16, 'triangle', 0.32, 0.12);
        this.playTone(783.99, 783.99, 0.16, 'triangle', 0.32, 0.24);
        this.playTone(1046.5, 1046.5, 0.42, 'triangle', 0.34, 0.36);
        break;
    }
  }
}

export const audioManager = new AudioManager();
