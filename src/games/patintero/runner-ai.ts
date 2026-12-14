import { IDLE_INPUT, type InputCommand, type Vec2 } from '../../core/types';
import { clamp, distance, normalize } from '../../core/vec2';
import { ramp } from '../../core/scoring';
import { linesAhead } from './ai';
import { COURT, MAX_LEVEL, PATOTOT_ID, type Guard, type PatinteroState } from './sim';

/** How far before a line the runner stops to size up its guard. */
const STANDOFF = 1.8;
/** Lanes sit this far either side of the center line: clear of the patotot, clear of the edge. */
const LANE_X = 2.2;
/** Seconds a feint lasts before the runner cuts back the other way. */
const FEINT_TIME = 0.4;
/** The patotot is a threat to a lane change while this close along z. */
const PATOTOT_DANGER = 3.5;
/** Lateral distance from a line guard the runner wants before stepping onto its line. */
const CLEAR = 1;

export interface RunnerSkill {
  /** Seconds between re-reading the guards. */
  reaction: number;
  /** Chance to fake one way before cutting the other, each time it sizes up a line. */
  feintChance: number;
  /** Chance to dodge when it breaks for a line. */
  dodgeChance: number;
  /** Lateral gap to the guard it wants before crossing. */
  gap: number;
  /** Seconds it waits at a line before going anyway. */
  patience: number;
}

export function runnerSkillFor(level: number): RunnerSkill {
  return {
    reaction: ramp(level, MAX_LEVEL, 0.3, 0.1),
    feintChance: ramp(level, MAX_LEVEL, 0.25, 0.85),
    dodgeChance: ramp(level, MAX_LEVEL, 0.2, 0.9),
    gap: ramp(level, MAX_LEVEL, 1.7, 1.2),
    patience: ramp(level, MAX_LEVEL, 3, 1.2),
  };
}

type Mode = 'approach' | 'feint' | 'break';

/**
 * The computer runner, for when the player guards. It runs to the far end and back,
 * stopping short of each line to read its guard, then breaks for the open side. At higher
 * levels it reacts faster, feints more and dodges through the gap.
 */
export class RunnerBrain {
  private mode: Mode = 'approach';
  private lane = LANE_X;
  private timer = 0;
  private modeTime = 0;
  /** Seconds spent waiting at the current line. */
  private waited = 0;
  private lineId: string | null = null;
  private dodgeHeld = false;
  private wantDodge = false;
  private last: Vec2 | null = null;

  constructor(private readonly rng: () => number = Math.random) {}

  think(s: PatinteroState, dt: number): InputCommand {
    const r = s.runner;
    // Sent home after a tag: start over.
    if (this.last && distance(this.last, r) > 1.5) this.reset();
    this.last = { x: r.x, z: r.z };

    const skill = runnerSkillFor(s.level);
    const dir = s.phase === 'going' ? 1 : -1;
    const line = linesAhead(s)[0] ?? null;
    if (line?.id !== this.lineId) {
      this.lineId = line?.id ?? null;
      this.mode = 'approach';
      this.waited = 0;
    }
    this.modeTime += dt;
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = skill.reaction;
      this.decide(s, line, skill, dir);
    }

    const toLine = line ? (line.lineZ - r.z) * dir : Infinity;
    let forward = 1;
    if (this.mode === 'approach' && toLine < STANDOFF + 0.6) {
      // Hold just short of the line while lining up.
      forward = clamp((toLine - STANDOFF) * 2, -1, 1);
      this.waited += dt;
    } else if (this.mode === 'feint') {
      forward = clamp((toLine - STANDOFF) * 2, -1, 1);
    } else if (line && toLine > -0.2 && toLine < 1.2 && Math.abs(r.x - line.pos.x) < CLEAR) {
      // Breaking, but the guard is still in the way: hold at the line until the lane is clear.
      forward = 0;
    }
    const lateral = clamp((this.lane - r.x) * 1.5, -1, 1);
    const move = normalize({ x: lateral, z: forward * dir });

    const dodge = this.wantDodge && !this.dodgeHeld;
    this.dodgeHeld = dodge;
    if (dodge) this.wantDodge = false;
    return { ...IDLE_INPUT, move, sprint: this.mode === 'break' || toLine > 4, dodge };
  }

  /** Re-reads the line ahead: picks the open lane, and decides whether to feint or break. */
  private decide(s: PatinteroState, line: Guard | null, skill: RunnerSkill, dir: number): void {
    if (!line) {
      this.mode = 'break';
      return;
    }
    const open = line.pos.x > 0 ? -LANE_X : LANE_X;
    const toLine = (line.lineZ - s.runner.z) * dir;

    if (this.mode === 'feint') {
      if (this.modeTime < FEINT_TIME) return;
      // Break for whichever side the guard left open: if it bit on the feint, that's a cut back.
      this.setMode('break');
      const cutBack = open !== this.lane;
      this.lane = open;
      this.wantDodge = cutBack && this.rng() < skill.dodgeChance;
      return;
    }
    if (this.mode === 'break') {
      // Still blocked at the line: switch to the open side even past the patotot, dodging if it can.
      if (toLine < 1.2 && Math.abs(s.runner.x - line.pos.x) < CLEAR && open !== this.lane) {
        this.lane = open;
        this.wantDodge = this.rng() < skill.dodgeChance;
      }
      return;
    }

    if (toLine > STANDOFF + 0.6) {
      if (this.canSwitchLane(s, open)) this.lane = open;
      return;
    }
    const gap = Math.abs(line.pos.x - this.lane);
    if (gap >= skill.gap || this.waited > skill.patience) {
      this.setMode('break');
      if (gap < skill.gap) this.wantDodge = true;
      return;
    }
    if (this.canSwitchLane(s, open) && this.canSwitchLane(s, -open) && this.rng() < skill.feintChance * skill.reaction * 3) {
      // Show the open side so the guard follows, then cut back behind it.
      this.lane = open;
      this.setMode('feint');
      return;
    }
    if (this.canSwitchLane(s, open)) this.lane = open;
  }

  /** Changing lanes crosses the center line: not with the patotot close by. */
  private canSwitchLane(s: PatinteroState, lane: number): boolean {
    if (Math.sign(lane) === Math.sign(this.lane)) return true;
    const patotot = s.guards.find((g) => g.id === PATOTOT_ID);
    const inCourt = s.runner.z > COURT.startZ && s.runner.z < COURT.endZ;
    return !patotot || !inCourt || Math.abs(patotot.pos.z - s.runner.z) > PATOTOT_DANGER;
  }

  private setMode(mode: Mode): void {
    this.mode = mode;
    this.modeTime = 0;
  }

  private reset(): void {
    this.mode = 'approach';
    this.lineId = null;
    this.waited = 0;
    this.wantDodge = false;
  }
}
