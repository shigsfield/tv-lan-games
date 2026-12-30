type BgmId = 'lobby' | 'battle' | 'finale';
type SfxId =
  | 'tap'
  | 'place'
  | 'reveal'
  | 'raid'
  | 'peace'
  | 'battle'
  | 'turn'
  | 'scout'
  | 'card'
  | 'win'
  | 'error';

const MUTE_STORAGE_KEY = 'rokugan_audio_muted';

/**
 * Singleton Web Audio API Engine with:
 * - 4-point BGM overlap mutex (loadingBgmId, bgmGeneration, activeBgmNodes Set, transition timers)
 * - 1.1s crossfade + -6dB ducking during priority SFX
 * - iOS Safari "interrupted"/"suspended" auto-recovery
 * - Procedural Japanese pentatonic (Yo scale) koto/taiko synthesizer fallback
 */
class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private muted = false;
  private currentBgmId: BgmId | null = null;
  private loadingBgmId: BgmId | null = null;
  private bgmGeneration = 0;
  private activeBgmNodes = new Set<AudioNode>();
  private loopTimer: ReturnType<typeof setTimeout> | null = null;
  private manifestChecked = false;
  private manifestTracks: Record<string, string> = {};
  private bufferCache = new Map<string, AudioBuffer>();
  private phoneMode = false;

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_STORAGE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  setPhoneMode(isPhone: boolean): void {
    this.phoneMode = isPhone;
  }

  isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      localStorage.setItem(MUTE_STORAGE_KEY, this.muted ? '1' : '0');
    } catch {
      // ignore
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.85, this.ctx.currentTime, 0.04);
    }
    return this.muted;
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.85;
      this.masterGain.connect(this.ctx.destination);

      this.bgmBus = this.ctx.createGain();
      this.bgmBus.gain.value = 0.28;
      this.bgmBus.connect(this.masterGain);

      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = 0.72;
      this.sfxBus.connect(this.masterGain);

      this.ctx.addEventListener('statechange', () => {
        if (this.ctx && (this.ctx.state === 'suspended' || (this.ctx.state as string) === 'interrupted')) {
          this.ctx.resume().catch(() => undefined);
        }
      });
    }
    if (this.ctx.state === 'suspended' || (this.ctx.state as string) === 'interrupted') {
      this.ctx.resume().catch(() => undefined);
    }
  }

  private async ensureManifest(): Promise<void> {
    if (this.manifestChecked) return;
    this.manifestChecked = true;
    try {
      const res = await fetch('/audio/manifest.json');
      if (res.ok) {
        const json = (await res.json()) as { tracks?: Record<string, string> };
        this.manifestTracks = json.tracks ?? {};
      }
    } catch {
      this.manifestTracks = {};
    }
  }

  private stopAllBgm(fadeSec = 0.8): void {
    if (this.loopTimer) {
      clearTimeout(this.loopTimer);
      this.loopTimer = null;
    }
    const ctx = this.ctx;
    for (const node of this.activeBgmNodes) {
      try {
        if (node instanceof GainNode && ctx) {
          node.gain.cancelScheduledValues(ctx.currentTime);
          node.gain.setTargetAtTime(0, ctx.currentTime, Math.max(0.05, fadeSec / 4));
        } else if (node instanceof OscillatorNode || node instanceof AudioBufferSourceNode) {
          node.stop(ctx ? ctx.currentTime + fadeSec : undefined);
        }
      } catch {
        // already stopped
      }
      setTimeout(() => {
        try {
          node.disconnect();
        } catch {
          // ignore
        }
      }, fadeSec * 1000 + 80);
    }
    this.activeBgmNodes.clear();
  }

  async playBgm(id: BgmId): Promise<void> {
    if (this.phoneMode) return; // Never play looping BGM on phone controllers
    if (this.currentBgmId === id || this.loadingBgmId === id) return; // 4. idempotent skip
    this.unlock();
    if (!this.ctx || !this.bgmBus) return;

    const myGen = ++this.bgmGeneration;
    this.loadingBgmId = id;
    this.stopAllBgm(1.0); // 2. fade & disconnect all active sources + 3. clear timer

    await this.ensureManifest();
    if (myGen !== this.bgmGeneration) return; // 1. monotonic generation check

    const url = this.manifestTracks[id];
    if (url) {
      try {
        let buf = this.bufferCache.get(url);
        if (!buf) {
          const resp = await fetch(url);
          if (!resp.ok) throw new Error('404');
          const arr = await resp.arrayBuffer();
          buf = await this.ctx.decodeAudioData(arr);
          this.bufferCache.set(url, buf);
        }
        if (myGen !== this.bgmGeneration) return;
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0, this.ctx.currentTime);
        g.gain.linearRampToValueAtTime(1, this.ctx.currentTime + 1.1);
        src.connect(g);
        g.connect(this.bgmBus);
        src.start();
        this.activeBgmNodes.add(src);
        this.activeBgmNodes.add(g);
        this.currentBgmId = id;
        this.loadingBgmId = null;
        return;
      } catch {
        // Fallback to procedural Japanese koto/ambient synth
      }
    }

    if (myGen !== this.bgmGeneration) return;
    this.currentBgmId = id;
    this.loadingBgmId = null;
    this.scheduleSynthLoop(id, myGen);
  }

  private scheduleSynthLoop(id: BgmId, gen: number): void {
    if (gen !== this.bgmGeneration || !this.ctx || !this.bgmBus || this.phoneMode) return;
    const now = this.ctx.currentTime;
    // Yo pentatonic frequencies (D, E, G, A, B)
    const motif =
      id === 'lobby'
        ? [293.66, 329.63, 392.0, 440.0, 392.0, 329.63]
        : id === 'battle'
          ? [220.0, 293.66, 329.63, 293.66, 261.63, 220.0]
          : [392.0, 440.0, 493.88, 587.33, 493.88, 440.0];

    const stepSec = id === 'battle' ? 0.65 : 0.95;
    motif.forEach((freq, idx) => {
      if (!this.ctx || !this.bgmBus) return;
      const t = now + idx * stepSec;
      const osc = this.ctx.createOscillator();
      osc.type = id === 'battle' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(id === 'battle' ? 0.14 : 0.1, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + stepSec * 1.45);
      osc.connect(g);
      g.connect(this.bgmBus);
      osc.start(t);
      osc.stop(t + stepSec * 1.5);
      this.activeBgmNodes.add(osc);
      this.activeBgmNodes.add(g);
    });

    this.loopTimer = setTimeout(() => {
      this.activeBgmNodes.clear();
      this.scheduleSynthLoop(id, gen);
    }, motif.length * stepSec * 1000 + 250);
  }

  private duckBgm(durationMs = 450): void {
    if (!this.ctx || !this.bgmBus || this.phoneMode) return;
    const t = this.ctx.currentTime;
    this.bgmBus.gain.cancelScheduledValues(t);
    this.bgmBus.gain.setTargetAtTime(0.14, t, 0.04); // ~ -6dB
    this.bgmBus.gain.setTargetAtTime(0.28, t + durationMs / 1000, 0.2);
  }

  playSfx(id: SfxId): void {
    this.unlock();
    if (!this.ctx || !this.sfxBus || this.muted) return;
    const now = this.ctx.currentTime;

    const tone = (
      freq: number,
      endFreq: number,
      dur: number,
      type: OscillatorType,
      vol: number,
      delay = 0
    ) => {
      if (!this.ctx || !this.sfxBus) return;
      const osc = this.ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + delay);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + delay + dur);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now + delay);
      g.gain.linearRampToValueAtTime(vol, now + delay + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
      osc.connect(g);
      g.connect(this.sfxBus);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.04);
    };

    switch (id) {
      case 'tap':
        tone(520, 440, 0.08, 'sine', 0.14);
        break;
      case 'place':
        tone(220, 120, 0.16, 'triangle', 0.26);
        break;
      case 'reveal':
        this.duckBgm(600);
        tone(392, 587, 0.18, 'triangle', 0.22);
        tone(587, 784, 0.26, 'sine', 0.2, 0.12);
        break;
      case 'raid':
        this.duckBgm(700);
        tone(140, 58, 0.42, 'sawtooth', 0.24);
        tone(110, 48, 0.36, 'triangle', 0.26, 0.06);
        break;
      case 'peace':
        this.duckBgm(500);
        tone(523.25, 523.25, 0.36, 'sine', 0.18);
        tone(659.25, 659.25, 0.42, 'sine', 0.16, 0.12);
        break;
      case 'battle':
        this.duckBgm(650);
        tone(160, 75, 0.28, 'triangle', 0.32);
        tone(240, 110, 0.22, 'sawtooth', 0.14, 0.16);
        break;
      case 'turn':
        tone(587.33, 587.33, 0.14, 'sine', 0.24);
        tone(880.0, 880.0, 0.24, 'sine', 0.22, 0.11);
        break;
      case 'scout':
        tone(660, 990, 0.18, 'sine', 0.2);
        break;
      case 'card':
        this.duckBgm(500);
        tone(440, 660, 0.22, 'triangle', 0.2);
        break;
      case 'win':
        this.duckBgm(1200);
        tone(392, 392, 0.24, 'triangle', 0.2);
        tone(493.88, 493.88, 0.24, 'triangle', 0.2, 0.15);
        tone(587.33, 587.33, 0.3, 'triangle', 0.22, 0.3);
        tone(783.99, 783.99, 0.55, 'sine', 0.25, 0.45);
        break;
      case 'error':
        tone(220, 170, 0.16, 'square', 0.08);
        break;
    }
  }
}

export const audioManager = new AudioManager();
