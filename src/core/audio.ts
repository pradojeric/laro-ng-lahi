import type { Vec2 } from './types';
import { distance } from './vec2';
import { TUNES, type Tune, type TuneName } from './tunes';

export type SfxName =
  | 'step' | 'tag' | 'clang' | 'whoosh' | 'whistle' | 'point' | 'pickup' | 'thud'
  | 'spotted' | 'win' | 'lose' | 'tick' | 'go' | 'click';

type KeyValueStore = Pick<Storage, 'getItem' | 'setItem'>;

const MUTE_KEY = 'laro-ng-lahi.muted';
const LOOKAHEAD = 0.12;
const MUSIC_BUS_BASE_GAIN = 0.32;

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

const midiToHz = (n: number): number => 440 * 2 ** ((n - 69) / 12);

/**
 * All sound is synthesized with Web Audio: no files. Browsers only allow audio after a
 * user gesture, so nothing plays until unlock() is called from one (the title screen).
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private tune: Tune | null = null;
  private tuneName: TuneName | null = null;
  private stepIndex = 0;
  private nextStepTime = 0;
  private scheduler = 0;
  private _muted: boolean;
  private _musicVolume = 0.7;
  private _sfxVolume = 0.85;

  constructor(private readonly store: KeyValueStore | null) {
    this._muted = store?.getItem(MUTE_KEY) === '1';
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else void this.ctx.resume();
    });
  }

  get muted(): boolean {
    return this._muted;
  }

  get musicVolume(): number {
    return this._musicVolume;
  }

  get sfxVolume(): number {
    return this._sfxVolume;
  }

  setMusicVolume(v: number): void {
    this._musicVolume = clamp01(v);
    if (this.musicBus && this.ctx) {
      this.musicBus.gain.setTargetAtTime(MUSIC_BUS_BASE_GAIN * this._musicVolume, this.ctx.currentTime, 0.02);
    }
  }

  setSfxVolume(v: number): void {
    this._sfxVolume = clamp01(v);
    if (this.sfxBus && this.ctx) {
      this.sfxBus.gain.setTargetAtTime(this._sfxVolume, this.ctx.currentTime, 0.02);
    }
  }

  /** Call from a user gesture (key press, tap). Safe to call repeatedly. */
  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this._muted ? 0 : 0.6;
      this.master.connect(ctx.destination);
      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = this._sfxVolume;
      this.sfxBus.connect(this.master);
      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = MUSIC_BUS_BASE_GAIN * this._musicVolume;
      this.musicBus.connect(this.master);
      this.noise = makeNoise(ctx);
      if (this.tuneName) this.startTune(this.tuneName);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  toggleMute(): boolean {
    this._muted = !this._muted;
    try {
      this.store?.setItem(MUTE_KEY, this._muted ? '1' : '0');
    } catch {
      // Storage blocked: the setting lasts for this session only.
    }
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this._muted ? 0 : 0.6, this.ctx.currentTime, 0.02);
    return this._muted;
  }

  /** Switches the looping background tune; null stops it. Remembered until audio is unlocked. */
  setTune(name: TuneName | null): void {
    if (name === this.tuneName) return;
    this.tuneName = name;
    window.clearInterval(this.scheduler);
    this.tune = null;
    if (name && this.ctx) this.startTune(name);
  }

  play(name: SfxName, volume = 1): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || ctx.state !== 'running') return;
    const t = ctx.currentTime + 0.005;
    const out = this.sfxBus;
    const v = volume;
    switch (name) {
      case 'step':
        this.noiseHit(out, t, 0.05, 0.07 * v, 'lowpass', 700);
        break;
      case 'tag':
        this.noiseHit(out, t, 0.12, 0.55 * v, 'bandpass', 1400);
        this.tone(out, t, 0.14, 'square', 0.18 * v, 200, 70);
        break;
      case 'clang':
        for (const [f, g] of [[880, 0.2], [1187, 0.14], [2093, 0.08]] as const) {
          this.tone(out, t, 0.6, 'triangle', g * v, f);
        }
        this.noiseHit(out, t, 0.04, 0.2 * v, 'highpass', 3000);
        break;
      case 'whoosh':
        this.noiseHit(out, t, 0.28, 0.3 * v, 'bandpass', 400, 2600);
        break;
      case 'whistle':
        this.whistle(out, t, 0.12, v);
        this.whistle(out, t + 0.18, 0.4, v);
        break;
      case 'point':
        this.tone(out, t, 0.08, 'square', 0.12 * v, 988);
        this.tone(out, t + 0.08, 0.25, 'square', 0.12 * v, 1319);
        break;
      case 'pickup':
        this.tone(out, t, 0.12, 'triangle', 0.25 * v, 660, 990);
        break;
      case 'thud':
        this.tone(out, t, 0.22, 'sine', 0.5 * v, 130, 50);
        break;
      case 'spotted':
        this.tone(out, t, 0.1, 'square', 0.14 * v, 784);
        this.tone(out, t + 0.1, 0.3, 'square', 0.14 * v, 1047);
        break;
      case 'win':
        [523, 659, 784, 1047].forEach((f, i) => this.tone(out, t + i * 0.1, i === 3 ? 0.45 : 0.12, 'square', 0.12 * v, f));
        break;
      case 'lose':
        [392, 370, 349, 262].forEach((f, i) => this.tone(out, t + i * 0.18, i === 3 ? 0.6 : 0.18, 'triangle', 0.3 * v, f));
        break;
      case 'tick':
        this.tone(out, t, 0.08, 'square', 0.12 * v, 880);
        break;
      case 'go':
        this.tone(out, t, 0.35, 'square', 0.14 * v, 1320);
        break;
      case 'click':
        this.tone(out, t, 0.03, 'square', 0.08 * v, 1200);
        break;
    }
  }

  private startTune(name: TuneName): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.tune = TUNES[name];
    this.stepIndex = 0;
    this.nextStepTime = ctx.currentTime + 0.1;
    this.scheduler = window.setInterval(() => this.scheduleMusic(), 25);
  }

  /** Lookahead scheduler: queues the 16th-note steps that start within the next LOOKAHEAD seconds. */
  private scheduleMusic(): void {
    const ctx = this.ctx;
    const tune = this.tune;
    const bus = this.musicBus;
    if (!ctx || !tune || !bus) return;
    const stepLen = 60 / tune.bpm / 4;
    // After a long stall (tab hidden), skip ahead instead of playing a burst of notes.
    if (this.nextStepTime < ctx.currentTime - 0.2) this.nextStepTime = ctx.currentTime + 0.05;
    while (this.nextStepTime < ctx.currentTime + LOOKAHEAD) {
      const i = this.stepIndex;
      const t = this.nextStepTime;
      const lead = tune.lead[i % tune.lead.length];
      if (lead) this.tone(bus, t, stepLen * 1.6, tune.leadWave, 0.11, midiToHz(lead));
      const bass = tune.bass[i % tune.bass.length];
      if (bass) this.tone(bus, t, stepLen * 2.2, 'triangle', 0.32, midiToHz(bass));
      const drum = tune.drums[i % tune.drums.length];
      if (drum === 'k') this.tone(bus, t, 0.14, 'sine', 0.5, 150, 40);
      else if (drum === 's') this.noiseHit(bus, t, 0.1, 0.2, 'bandpass', 1800);
      else if (drum === 'h') this.noiseHit(bus, t, 0.03, 0.08, 'highpass', 7000);
      this.stepIndex += 1;
      this.nextStepTime += stepLen;
    }
  }

  private tone(
    out: AudioNode, t: number, dur: number, type: OscillatorType, gain: number, freq: number, slideTo?: number,
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private noiseHit(
    out: AudioNode, t: number, dur: number, gain: number, filter: BiquadFilterType, freq: number, sweepTo?: number,
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.noise) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  /** A referee's pea whistle: a high tone with fast vibrato. */
  private whistle(out: AudioNode, t: number, dur: number, v: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    osc.frequency.value = 2300;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 28;
    const depth = ctx.createGain();
    depth.gain.value = 120;
    lfo.connect(depth).connect(osc.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.12 * v, t + 0.01);
    g.gain.setValueAtTime(0.12 * v, t + dur - 0.03);
    g.gain.linearRampToValueAtTime(0, t + dur);
    osc.connect(g).connect(out);
    osc.start(t);
    lfo.start(t);
    osc.stop(t + dur + 0.02);
    lfo.stop(t + dur + 0.02);
  }
}

function makeNoise(ctx: AudioContext): AudioBuffer {
  const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

/** Plays a soft footstep every stride's worth of distance a character covers. */
export class Footsteps {
  private travelled = 0;
  private last: Vec2 | null = null;

  constructor(
    private readonly audio: AudioEngine,
    private readonly stride = 0.95,
    private readonly volume = 1,
  ) {}

  update(pos: Vec2): void {
    const d = this.last ? distance(pos, this.last) : 0;
    this.last = { x: pos.x, z: pos.z };
    if (d > 1.5) return; // teleport (respawn), not a step
    this.travelled += d;
    if (this.travelled >= this.stride) {
      this.travelled = 0;
      this.audio.play('step', this.volume);
    }
  }
}
