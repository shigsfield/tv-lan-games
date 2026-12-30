type BgmId = 'lobby' | 'stealth' | 'finale';
type SfxId =
  | 'tap'
  | 'confirm'
  | 'turn'
  | 'ping'
  | 'silent'
  | 'torpedo'
  | 'hit'
  | 'miss'
  | 'alarm'
  | 'win'
  | 'error';

const MUTE_STORAGE_KEY = 'sonar_audio_muted';

/**
 * Singleton Web Audio API Engine with:
 * - 4-point BGM overlap mutex (loadingBgmId, bgmGeneration, activeBgmNodes Set, timer cancel)
 * - 1.1s crossfade + -6dB ducking during priority SFX
 * - iOS Safari "interrupted"/"suspended" auto-recovery
 * - Atmospheric deep-sea sonar ping & ambient synth fallback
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
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.85;
      this.masterGain.connect(this.ctx.destination);

      this.bgmBus = this.ctx.createGain();
      this.bgmBus.gain.value = 0.24;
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

  private stopAllBgm(fadeSec = 0.9): void {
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
    if (this.phoneMode) return;
    if (this.currentBgmId === id || this.loadingBgmId === id) return;
    this.unlock();
    if (!this.ctx || !this.bgmBus) return;

    const myGen = ++this.bgmGeneration;
    this.loadingBgmId = id;
    this.stopAllBgm(1.0);

    await this.ensureManifest();
    if (myGen !== this.bgmGeneration) return;

    const url = this.manifestTracks[id];
    if (url) {
      try {
        let buf = this.bufferCache.get(url);
        if (!buf) {
          const resp = await fetch(url);
          if (!resp.ok) throw new Error('missing');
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
        // Fall through to procedural deep-sea synth
      }
    }

    if (myGen !== this.bgmGeneration) return;
    this.currentBgmId = id;
    this.loadingBgmId = null;
    this.scheduleDeepSeaLoop(id, myGen);
  }

  private scheduleDeepSeaLoop(id: BgmId, gen: number): void {
    if (gen !== this.bgmGeneration || !this.ctx || !this.bgmBus || this.phoneMode) return;
    const now = this.ctx.currentTime;
    const chords =
      id === 'lobby'
        ? [130.81, 164.81, 196.0, 246.94] // Cmaj7 gentle ocean calm
        : id === 'stealth'
          ? [110.0, 130.81, 164.81, 196.0] // Am7 tension
          : [146.83, 196.0, 220.0, 293.66]; // Dsus4/G finale lift

    const duration = id === 'stealth' ? 4.4 : 4.8;
    chords.forEach((freq, idx) => {
      if (!this.ctx || !this.bgmBus) return;
      const osc = this.ctx.createOscillator();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.2);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(idx === 0 ? 0.085 : 0.04, now + 1.0);
      g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(g);
      g.connect(this.bgmBus);
      osc.start(now + idx * 0.15);
      osc.stop(now + duration + 0.1);
      this.activeBgmNodes.add(osc);
      this.activeBgmNodes.add(g);
    });

    // Subtle distant sonar pulse in stealth mode
    if (id === 'stealth') {
      const pOsc = this.ctx.createOscillator();
      pOsc.type = 'sine';
      pOsc.frequency.setValueAtTime(1046.5, now + 2.4);
      const pg = this.ctx.createGain();
      pg.gain.setValueAtTime(0.0001, now + 2.4);
      pg.gain.linearRampToValueAtTime(0.055, now + 2.42);
      pg.gain.exponentialRampToValueAtTime(0.0001, now + 3.4);
      pOsc.connect(pg);
      pg.connect(this.bgmBus);
      pOsc.start(now + 2.4);
      pOsc.stop(now + 3.45);
      this.activeBgmNodes.add(pOsc);
      this.activeBgmNodes.add(pg);
    }

    this.loopTimer = setTimeout(() => {
      this.activeBgmNodes.clear();
      this.scheduleDeepSeaLoop(id, gen);
    }, duration * 1000 + 180);
  }

  private duckBgm(durationMs = 550): void {
    if (!this.ctx || !this.bgmBus || this.phoneMode) return;
    const t = this.ctx.currentTime;
    this.bgmBus.gain.cancelScheduledValues(t);
    this.bgmBus.gain.setTargetAtTime(0.11, t, 0.04); // ~ -6dB
    this.bgmBus.gain.setTargetAtTime(0.24, t + durationMs / 1000, 0.25);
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
      osc.frequency.exponentialRampToValueAtTime(Math.max(36, endFreq), now + delay + dur);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now + delay);
      g.gain.linearRampToValueAtTime(vol, now + delay + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
      osc.connect(g);
      g.connect(this.sfxBus);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.05);
    };

    switch (id) {
      case 'tap':
        tone(540, 460, 0.07, 'sine', 0.12);
        break;
      case 'confirm':
        tone(440, 587, 0.14, 'triangle', 0.22);
        break;
      case 'turn':
        tone(659.25, 659.25, 0.12, 'sine', 0.22);
        tone(987.77, 987.77, 0.26, 'sine', 0.2, 0.1);
        break;
      case 'ping':
        this.duckBgm(500);
        tone(1174.66, 1140, 0.65, 'sine', 0.22);
        tone(1174.66, 1120, 0.35, 'sine', 0.08, 0.28);
        break;
      case 'silent':
        tone(180, 95, 0.38, 'sine', 0.2);
        break;
      case 'torpedo':
        this.duckBgm(800);
        tone(320, 72, 0.52, 'sawtooth', 0.18);
        tone(120, 42, 0.65, 'triangle', 0.28, 0.22);
        break;
      case 'hit':
        this.duckBgm(750);
        tone(160, 45, 0.45, 'sawtooth', 0.25);
        tone(523.25, 783.99, 0.28, 'triangle', 0.22, 0.12);
        break;
      case 'miss':
        tone(210, 90, 0.26, 'sine', 0.16);
        break;
      case 'alarm':
        this.duckBgm(900);
        tone(440, 310, 0.25, 'sawtooth', 0.14);
        tone(440, 310, 0.25, 'sawtooth', 0.14, 0.3);
        break;
      case 'win':
        this.duckBgm(1200);
        tone(392, 392, 0.24, 'triangle', 0.2);
        tone(493.88, 493.88, 0.24, 'triangle', 0.2, 0.15);
        tone(587.33, 587.33, 0.28, 'triangle', 0.22, 0.3);
        tone(783.99, 783.99, 0.55, 'sine', 0.25, 0.45);
        break;
      case 'error':
        tone(230, 175, 0.14, 'square', 0.08);
        break;
    }
  }
}

export const audioManager = new AudioManager();
