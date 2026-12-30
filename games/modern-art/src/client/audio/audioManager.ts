export type BgmTrackId = 'lobby' | 'gallery' | 'auction' | 'finale';

export type SfxId =
  | 'tap'
  | 'invalid'
  | 'cardPlay'
  | 'bid'
  | 'gavel'
  | 'seasonEnd'
  | 'finale'
  | 'turnArrive'
  | 'soldIncome'
  | 'actionRequired';

interface ActiveBgmSource {
  trackId: BgmTrackId;
  source: AudioBufferSourceNode;
  gain: GainNode;
}

const MUTE_KEY = 'modernArt.audio.muted';

class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;

  private muted = false;
  private isPhoneMode = false;
  private manifestTracks: Record<string, string> = {};
  private manifestLoaded = false;

  // 4-point BGM mutex prevention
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
      this.stopBgm(120);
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
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.bgmBus = this.ctx.createGain();
      this.sfxBus = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 1;
      this.bgmBus.gain.value = 0.24;
      this.sfxBus.gain.value = 0.65;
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
      // Fall back to procedural synth audio seamlessly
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
        // Fallback to synth below
      }
    }

    const synth = await this.synthBgmLoop(trackId);
    if (synth) this.bufferCache.set(trackId, synth);
    return synth;
  }

  private async synthBgmLoop(trackId: BgmTrackId): Promise<AudioBuffer | null> {
    if (typeof OfflineAudioContext === 'undefined') return null;
    const sampleRate = 22050;
    const duration = trackId === 'auction' ? 6.0 : 8.0;
    const offline = new OfflineAudioContext(1, Math.floor(sampleRate * duration), sampleRate);

    // Warm gallery chamber chords
    const chords: Record<BgmTrackId, number[][]> = {
      lobby: [
        [261.63, 329.63, 392.0], // Cmaj
        [220.0, 261.63, 329.63], // Am
        [174.61, 220.0, 261.63], // Fmaj
        [196.0, 246.94, 293.66], // G
      ],
      gallery: [
        [293.66, 349.23, 440.0, 523.25], // Dm7
        [246.94, 293.66, 392.0, 493.88], // G/B
        [261.63, 329.63, 392.0, 493.88], // Cmaj7
        [220.0, 261.63, 329.63, 392.0],  // Am7
      ],
      auction: [
        [220.0, 261.63, 329.63],
        [246.94, 293.66, 349.23],
        [261.63, 329.63, 392.0],
        [246.94, 311.13, 392.0],
      ],
      finale: [
        [261.63, 329.63, 392.0, 523.25],
        [349.23, 440.0, 523.25, 659.25],
        [392.0, 493.88, 587.33, 783.99],
        [261.63, 329.63, 392.0, 523.25],
      ],
    };

    const prog = chords[trackId];
    const barDur = duration / prog.length;

    prog.forEach((notes, barIdx) => {
      const barStart = barIdx * barDur;
      notes.forEach((freq, i) => {
        const osc = offline.createOscillator();
        const gain = offline.createGain();
        osc.type = trackId === 'auction' ? 'triangle' : 'sine';
        osc.frequency.value = freq;
        const onset = barStart + i * (trackId === 'finale' ? 0.14 : 0.09);
        gain.gain.setValueAtTime(0.0001, onset);
        gain.gain.linearRampToValueAtTime(trackId === 'auction' ? 0.065 : 0.08, onset + 0.11);
        gain.gain.exponentialRampToValueAtTime(0.001, Math.min(duration, barStart + barDur - 0.04));
        osc.connect(gain);
        gain.connect(offline.destination);
        osc.start(onset);
        osc.stop(Math.min(duration, barStart + barDur));
      });
    });

    try {
      return await offline.startRendering();
    } catch {
      return null;
    }
  }

  async playBgm(trackId: BgmTrackId): Promise<void> {
    if (this.isPhoneMode) return;
    // 4) Idempotent skip
    if (this.activeBgmId === trackId || this.loadingBgmId === trackId) return;

    const ctx = this.ensureContext();
    if (!ctx || !this.bgmBus) return;

    // 3) Cancel delayed transition timer
    if (this.pendingStartTimer) {
      clearTimeout(this.pendingStartTimer);
      this.pendingStartTimer = null;
    }

    // 1) Single-flight guard + monotonic generation counter
    const gen = ++this.bgmGeneration;
    this.loadingBgmId = trackId;

    const buffer = await this.loadOrSynthBgm(trackId);
    if (this.bgmGeneration !== gen) return;
    this.loadingBgmId = null;
    if (!buffer || !this.ctx || !this.bgmBus) return;

    // 2) Fade out, stop, disconnect ALL existing sources
    this.stopAllActiveSources(1100);

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const gain = this.ctx.createGain();
    const now = this.ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(1, now + 1.1);
    src.connect(gain);
    gain.connect(this.bgmBus);
    src.start(now);

    this.activeBgmSources.add({ trackId, source: src, gain });
    this.activeBgmId = trackId;
  }

  stopBgm(fadeMs = 600): void {
    this.bgmGeneration += 1;
    this.loadingBgmId = null;
    if (this.pendingStartTimer) {
      clearTimeout(this.pendingStartTimer);
      this.pendingStartTimer = null;
    }
    this.stopAllActiveSources(fadeMs);
    this.activeBgmId = null;
  }

  private stopAllActiveSources(fadeMs: number): void {
    const ctx = this.ctx;
    const toStop = Array.from(this.activeBgmSources);
    this.activeBgmSources.clear();
    for (const item of toStop) {
      try {
        if (ctx) {
          const now = ctx.currentTime;
          item.gain.gain.cancelScheduledValues(now);
          item.gain.gain.setValueAtTime(Math.max(0.0001, item.gain.gain.value), now);
          item.gain.gain.linearRampToValueAtTime(0.0001, now + fadeMs / 1000);
          setTimeout(() => {
            try {
              item.source.stop();
              item.source.disconnect();
              item.gain.disconnect();
            } catch {
              // ignore already stopped
            }
          }, fadeMs + 60);
        } else {
          item.source.stop();
          item.source.disconnect();
        }
      } catch {
        // ignore stop errors
      }
    }
  }

  private duckBgm(): void {
    if (!this.bgmBus || !this.ctx || this.isPhoneMode) return;
    if (this.duckTimer) clearTimeout(this.duckTimer);
    const now = this.ctx.currentTime;
    this.bgmBus.gain.setTargetAtTime(0.12, now, 0.05); // ~ -6dB
    this.duckTimer = setTimeout(() => {
      if (this.bgmBus && this.ctx) {
        this.bgmBus.gain.setTargetAtTime(0.24, this.ctx.currentTime, 0.18);
      }
    }, 900);
  }

  playSfx(sfx: SfxId): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus || this.muted) return;
    if (ctx.state === 'suspended' || (ctx.state as string) === 'interrupted') {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const tone = (freq: number, start: number, dur: number, type: OscillatorType = 'sine', peak = 0.25) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + start);
      gain.gain.setValueAtTime(0.0001, now + start);
      gain.gain.linearRampToValueAtTime(peak, now + start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
      osc.connect(gain);
      gain.connect(this.sfxBus!);
      osc.start(now + start);
      osc.stop(now + start + dur + 0.02);
    };

    switch (sfx) {
      case 'tap':
        tone(540, 0, 0.07, 'sine', 0.14);
        break;
      case 'invalid':
        tone(220, 0, 0.11, 'triangle', 0.19);
        tone(172, 0.09, 0.14, 'triangle', 0.19);
        break;
      case 'cardPlay':
        tone(370, 0, 0.09, 'triangle', 0.22);
        tone(510, 0.05, 0.12, 'sine', 0.18);
        break;
      case 'bid':
        tone(640, 0, 0.08, 'sine', 0.2);
        tone(820, 0.05, 0.11, 'sine', 0.18);
        break;
      case 'gavel':
        this.duckBgm();
        tone(190, 0, 0.09, 'triangle', 0.34);
        tone(130, 0.04, 0.14, 'sine', 0.28);
        tone(587.33, 0.14, 0.28, 'sine', 0.2);
        break;
      case 'seasonEnd':
        this.duckBgm();
        tone(392, 0, 0.2, 'triangle', 0.24);
        tone(493.88, 0.11, 0.22, 'triangle', 0.24);
        tone(587.33, 0.22, 0.3, 'triangle', 0.26);
        tone(783.99, 0.35, 0.45, 'sine', 0.28);
        break;
      case 'finale':
        this.duckBgm();
        tone(523.25, 0, 0.25, 'triangle', 0.26);
        tone(659.25, 0.14, 0.25, 'triangle', 0.26);
        tone(783.99, 0.28, 0.28, 'triangle', 0.28);
        tone(1046.5, 0.42, 0.55, 'sine', 0.3);
        break;
      case 'turnArrive':
        tone(587.33, 0, 0.14, 'sine', 0.26);
        tone(880, 0.12, 0.22, 'sine', 0.28);
        break;
      case 'soldIncome':
        tone(523.25, 0, 0.1, 'sine', 0.24);
        tone(659.25, 0.08, 0.1, 'sine', 0.24);
        tone(783.99, 0.16, 0.26, 'sine', 0.26);
        break;
      case 'actionRequired':
        tone(440, 0, 0.12, 'triangle', 0.22);
        tone(659.25, 0.11, 0.18, 'triangle', 0.24);
        break;
    }
  }
}

export const audioManager = new AudioManager();
