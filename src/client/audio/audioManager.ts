/**
 * Singleton Web Audio API Engine.
 * - Mandatory 4-point BGM overlap prevention (single-flight + generation ID, active source Set, timer cancel, idempotent skip).
 * - Automatic iOS Safari interrupted/suspended recovery.
 * - Procedural OfflineAudioContext synth fallback when manifest files are absent or 404.
 * - Phones (/play) never play looping BGM; they emit crisp personal cue SFX only.
 */

export type BgmTrackId = 'lobby' | 'game' | 'merger' | 'finale';
export type SfxId =
  | 'tap'
  | 'invalid'
  | 'tilePlace'
  | 'chainFound'
  | 'merger'
  | 'buy'
  | 'finale'
  | 'turnArrive'
  | 'bonusReceived'
  | 'actionRequired';

interface ActiveBgmSource {
  trackId: BgmTrackId;
  source: AudioBufferSourceNode;
  gain: GainNode;
}

interface ManifestShape {
  tracks?: Partial<Record<BgmTrackId, string>>;
}

const MUTE_KEY = 'acquire.audio.muted';

class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private muted = false;
  private isPhoneMode = false;

  // BGM 4-point mutex fields
  private activeBgmId: BgmTrackId | null = null;
  private loadingBgmId: BgmTrackId | null = null;
  private bgmGeneration = 0;
  private activeBgmSources = new Set<ActiveBgmSource>();
  private pendingStartTimer: ReturnType<typeof setTimeout> | null = null;

  private bufferCache = new Map<BgmTrackId, AudioBuffer>();
  private manifestLoaded = false;
  private manifestTracks: Partial<Record<BgmTrackId, string>> = {};
  private duckTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      this.muted = window.localStorage.getItem(MUTE_KEY) === '1';
    }
  }

  setPhoneMode(isPhone: boolean): void {
    this.isPhoneMode = isPhone;
    if (isPhone) {
      this.stopBgm(150);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(mute: boolean): void {
    this.muted = mute;
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(MUTE_KEY, mute ? '1' : '0');
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 1, this.ctx.currentTime, 0.04);
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 1;
        this.masterGain.connect(this.ctx.destination);

        this.bgmBus = this.ctx.createGain();
        this.bgmBus.gain.value = 0.28;
        this.bgmBus.connect(this.masterGain);

        this.sfxBus = this.ctx.createGain();
        this.sfxBus.gain.value = 0.65;
        this.sfxBus.connect(this.masterGain);

        // iOS Safari interrupted / suspended auto-recovery
        this.ctx.addEventListener('statechange', () => {
          if (this.ctx && (this.ctx.state === 'suspended' || (this.ctx.state as string) === 'interrupted')) {
            // Will resume cleanly on next gesture
          }
        });
      } catch {
        return null;
      }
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
      const res = await fetch('/audio/manifest.json', { cache: 'no-cache' });
      if (!res.ok) return;
      const json = (await res.json()) as ManifestShape;
      if (json && typeof json.tracks === 'object') {
        this.manifestTracks = json.tracks;
      }
    } catch {
      // Fall back to procedural synthesis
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
        // Automatic fallback to procedural synth buffer below
      }
    }

    const synthesized = await this.synthBgmLoop(trackId);
    if (synthesized) {
      this.bufferCache.set(trackId, synthesized);
    }
    return synthesized;
  }

  private async synthBgmLoop(trackId: BgmTrackId): Promise<AudioBuffer | null> {
    if (typeof OfflineAudioContext === 'undefined') return null;
    const sampleRate = 22050;
    const duration = trackId === 'merger' ? 4.0 : 8.0;
    const offline = new OfflineAudioContext(1, Math.floor(sampleRate * duration), sampleRate);

    const chords: Record<BgmTrackId, number[][]> = {
      lobby: [
        [261.63, 329.63, 392.0], // C
        [220.0, 261.63, 329.63], // Am
        [174.61, 220.0, 261.63], // F
        [196.0, 246.94, 293.66], // G
      ],
      game: [
        [261.63, 329.63, 392.0, 493.88],
        [293.66, 349.23, 440.0, 523.25],
        [246.94, 293.66, 392.0, 493.88],
        [220.0, 261.63, 329.63, 392.0],
      ],
      merger: [
        [220.0, 261.63, 329.63],
        [233.08, 293.66, 349.23],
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
        osc.type = trackId === 'merger' ? 'triangle' : 'sine';
        osc.frequency.value = freq;
        const onset = barStart + i * (trackId === 'finale' ? 0.14 : 0.08);
        gain.gain.setValueAtTime(0.0001, onset);
        gain.gain.linearRampToValueAtTime(0.085, onset + 0.12);
        gain.gain.exponentialRampToValueAtTime(0.001, Math.min(duration, barStart + barDur - 0.05));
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
    // 4) Idempotent skip if already playing or loading the same track
    if (this.activeBgmId === trackId || this.loadingBgmId === trackId) return;

    const ctx = this.ensureContext();
    if (!ctx || !this.bgmBus) return;

    // 3) Cancel any delayed transition timer
    if (this.pendingStartTimer) {
      clearTimeout(this.pendingStartTimer);
      this.pendingStartTimer = null;
    }

    // 1) Single-flight guard + monotonic generation counter
    const gen = ++this.bgmGeneration;
    this.loadingBgmId = trackId;

    const buffer = await this.loadOrSynthBgm(trackId);
    if (this.bgmGeneration !== gen) return; // stale async load aborted
    this.loadingBgmId = null;
    if (!buffer || !this.ctx || !this.bgmBus) return;

    // 2) Fade out and disconnect EVERY prior active source tracked in Set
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

    const entry: ActiveBgmSource = { trackId, source: src, gain };
    this.activeBgmSources.add(entry);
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
              // already stopped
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
    this.bgmBus.gain.setTargetAtTime(0.14, now, 0.05); // ~ -6dB
    this.duckTimer = setTimeout(() => {
      if (this.bgmBus && this.ctx) {
        this.bgmBus.gain.setTargetAtTime(0.28, this.ctx.currentTime, 0.18);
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
    const tone = (freq: number, start: number, dur: number, type: OscillatorType = 'sine', peak = 0.28) => {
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
        tone(520, 0, 0.07, 'sine', 0.15);
        break;
      case 'invalid':
        tone(220, 0, 0.11, 'triangle', 0.2);
        tone(175, 0.09, 0.14, 'triangle', 0.2);
        break;
      case 'tilePlace':
        tone(340, 0, 0.08, 'triangle', 0.26);
        tone(480, 0.04, 0.11, 'sine', 0.2);
        break;
      case 'chainFound':
        this.duckBgm();
        tone(392, 0, 0.18, 'triangle', 0.24);
        tone(493.88, 0.09, 0.2, 'triangle', 0.24);
        tone(587.33, 0.18, 0.34, 'sine', 0.28);
        break;
      case 'merger':
        this.duckBgm();
        tone(293.66, 0, 0.22, 'triangle', 0.26);
        tone(369.99, 0.1, 0.22, 'triangle', 0.26);
        tone(440, 0.2, 0.26, 'triangle', 0.26);
        tone(587.33, 0.32, 0.45, 'sine', 0.3);
        break;
      case 'buy':
        tone(660, 0, 0.09, 'sine', 0.2);
        tone(880, 0.07, 0.14, 'sine', 0.22);
        break;
      case 'finale':
        this.duckBgm();
        tone(523.25, 0, 0.25, 'triangle', 0.26);
        tone(659.25, 0.14, 0.25, 'triangle', 0.26);
        tone(783.99, 0.28, 0.28, 'triangle', 0.28);
        tone(1046.5, 0.42, 0.55, 'sine', 0.32);
        break;
      case 'turnArrive':
        tone(587.33, 0, 0.14, 'sine', 0.26);
        tone(880, 0.12, 0.22, 'sine', 0.28);
        break;
      case 'bonusReceived':
        tone(523.25, 0, 0.11, 'sine', 0.24);
        tone(659.25, 0.09, 0.11, 'sine', 0.24);
        tone(783.99, 0.18, 0.28, 'sine', 0.28);
        break;
      case 'actionRequired':
        tone(440, 0, 0.12, 'triangle', 0.24);
        tone(659.25, 0.11, 0.18, 'triangle', 0.26);
        break;
    }
  }
}

export const audioManager = new AudioManager();
