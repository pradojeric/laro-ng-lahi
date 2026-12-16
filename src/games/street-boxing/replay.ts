import type { BoxingEvent, FighterState, StreetBoxingState } from './types';

/**
 * Knockdown replay: a rolling buffer of the last moments of fighting, played back in slow motion
 * after every knockdown while the game holds the sim still. Pure data and timing; the view renders the frames.
 */

/** Real seconds of the live knockdown (the fall) before the replay cuts in. */
export const REPLAY_LIVE_DELAY = 0.7;
/** Seconds of fighting replayed, ending on the knockdown blow. */
export const REPLAY_FOOTAGE = 1.2;
export const REPLAY_SPEED = 0.3;
/** Real seconds the last frame holds so the slowed fall plays out. */
export const REPLAY_HOLD = 0.6;
/** Real seconds after the knockdown before a key press can skip, so get-up mashing doesn't skip by accident. */
export const REPLAY_SKIP_LOCKOUT = 0.4;

export interface ReplayFrame {
  player: FighterState;
  opponent: FighterState;
  /** Events of this tick that the view replays (hits, blocks, knockdowns). */
  events: BoxingEvent[];
  dt: number;
}

export type ReplayStep =
  | { stage: 'live' }
  | {
      stage: 'playback';
      frame: ReplayFrame;
      /** True on the first playback step: snap the view to this frame. */
      cut: boolean;
      /** Events of every frame passed on this step. */
      events: BoxingEvent[];
      /** Slowed time for view animation. */
      viewDt: number;
      /** 0..1 through the playback, for camera moves. */
      progress: number;
    }
  | { stage: 'done' };

const REPLAYED_EVENTS = new Set<BoxingEvent['kind']>(['hit', 'block', 'parry', 'slip', 'knockdown']);

function snapshot(f: FighterState): FighterState {
  return structuredClone(f);
}

export class KnockdownReplay {
  private frames: ReplayFrame[] = [];
  private footage: ReplayFrame[] = [];
  private age = 0;
  /** Sim-time position in the footage. */
  private t = 0;
  private index = -1;
  private holdLeft = 0;
  private playing = false;

  get active(): boolean {
    return this.playing;
  }

  get canSkip(): boolean {
    return this.playing && this.age >= REPLAY_SKIP_LOCKOUT;
  }

  /** Records one fixed tick of fighting. Call after the sim step, with that step's events. */
  record(state: StreetBoxingState, events: BoxingEvent[], dt: number): void {
    this.frames.push({
      player: snapshot(state.player),
      opponent: snapshot(state.opponent),
      events: events.filter((e) => REPLAYED_EVENTS.has(e.kind)),
      dt,
    });
    let span = 0;
    for (const f of this.frames) span += f.dt;
    while (this.frames.length > 1 && span - this.frames[0].dt >= REPLAY_FOOTAGE) {
      span -= this.frames[0].dt;
      this.frames.shift();
    }
  }

  /** Drops recorded footage (between rounds, after a get-up, on a new challenger). */
  clear(): void {
    this.frames = [];
  }

  /** Starts a replay of the recorded footage. Returns false when there is nothing to show. */
  start(): boolean {
    if (this.frames.length === 0) return false;
    this.footage = this.frames;
    this.frames = [];
    this.age = 0;
    this.t = 0;
    this.index = -1;
    this.holdLeft = REPLAY_HOLD;
    this.playing = true;
    return true;
  }

  skip(): void {
    this.playing = false;
    this.footage = [];
  }

  private get length(): number {
    let span = 0;
    for (const f of this.footage) span += f.dt;
    return span;
  }

  /** Advances by real time. */
  step(realDt: number): ReplayStep {
    if (!this.playing) return { stage: 'done' };
    this.age += realDt;
    if (this.age < REPLAY_LIVE_DELAY) return { stage: 'live' };

    const cut = this.index < 0;
    const viewDt = realDt * REPLAY_SPEED;
    if (!cut) this.t += viewDt;

    // Frame i covers footage time [start_i, start_i + dt_i).
    const events: BoxingEvent[] = [];
    let start = 0;
    let next = 0;
    for (let i = 0; i < this.footage.length; i++) {
      if (start > this.t) break;
      next = i;
      start += this.footage[i].dt;
    }
    for (let i = this.index + 1; i <= next; i++) events.push(...this.footage[i].events);
    this.index = next;

    const length = this.length;
    if (this.t >= length) {
      this.holdLeft -= realDt;
      if (this.holdLeft <= 0) {
        this.skip();
        return { stage: 'done' };
      }
    }
    return {
      stage: 'playback',
      frame: this.footage[this.index],
      cut,
      events,
      viewDt,
      progress: Math.min(1, length > 0 ? this.t / length : 1),
    };
  }
}

/** The state the view and camera see for a replay frame: fighting, nobody counted out. */
export function replayState(state: StreetBoxingState, frame: ReplayFrame): StreetBoxingState {
  return { ...state, player: frame.player, opponent: frame.opponent, phase: 'fighting', knockdown: null };
}
