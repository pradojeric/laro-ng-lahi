import { IDLE_INPUT, type InputCommand, type Vec2 } from '../../core/types';
import { clamp, distance, normalize } from '../../core/vec2';
import { ramp } from '../../core/scoring';
import { linesAhead } from './ai';
import { COURT, MAX_LEVEL, PATOTOT_ID, type Guard, type PatinteroState } from './sim';

/** Candidate x-lanes across both halves of the court, well clear of the patotot's center line. */
const CANDIDATE_LANES = [-2.5, -1.9, -1.4, 1.4, 1.9, 2.5] as const;
/** How far before a line the runner slows to size up a contested guard. */
const STANDOFF = 1.85;
/** How far back from a line the runner retreats when blocked before re-attacking. */
const RETREAT_DIST = 2.2;
/** Minimum seconds a feint commits visibly before reacting to a guard bite. */
const FEINT_MIN = 0.2;
/** Maximum seconds a feint lasts before cutting back. */
const FEINT_MAX = 0.38;
/** Maximum seconds spent backing off in retreat before re-entering approach. */
const RETREAT_MAX = 0.35;
/** The patotot is a threat to lane changes across center within this z distance. */
const PATOTOT_DANGER = 3.2;
/** Lateral distance from a line guard the runner wants when stepping onto its line. */
const CLEAR = 1.05;
/** Maximum tracked guard speed for velocity estimation. */
const MAX_GUARD_SPEED = 6;

export interface RunnerSkill {
  /** Seconds between re-reading the guards. */
  reaction: number;
  /** Chance to fake one way before cutting the other, each time it sizes up a line. */
  feintChance: number;
  /** Chance to chain a second feint if the guard didn't bite on the first. */
  doubleFeintChance: number;
  /** Chance to dodge when breaking through a tight gap or cutting back. */
  dodgeChance: number;
  /** Lateral gap to the guard it wants before crossing. */
  gap: number;
  /** Seconds it waits at a line before forcing a break. */
  patience: number;
  /** Seconds ahead to project guard movement when scoring lanes. */
  momentumRead: number;
  /** Weight given to aligning with the open half of the second line ahead. */
  lookahead: number;
}

export function runnerSkillFor(level: number): RunnerSkill {
  return {
    reaction: ramp(level, MAX_LEVEL, 0.28, 0.1),
    feintChance: ramp(level, MAX_LEVEL, 0.25, 0.85),
    doubleFeintChance: ramp(level, MAX_LEVEL, 0, 0.45),
    dodgeChance: ramp(level, MAX_LEVEL, 0.2, 0.9),
    gap: ramp(level, MAX_LEVEL, 1.65, 1.15),
    patience: ramp(level, MAX_LEVEL, 2.6, 1.1),
    momentumRead: ramp(level, MAX_LEVEL, 0.1, 0.45),
    lookahead: ramp(level, MAX_LEVEL, 0.1, 0.4),
  };
}

type Mode = 'approach' | 'feint' | 'break' | 'retreat';

/**
 * The computer runner, for when the player guards. It reads guard momentum, scores
 * dynamic lanes around both line guards and the patotot, feints to bait over-commits,
 * retreats to reset if blocked instead of freezing, and manages stamina and dodges.
 */
export class RunnerBrain {
  private mode: Mode = 'approach';
  private lane = 1.5;
  private feintLane = 1.5;
  private feintsUsed = 0;
  private timer = 0;
  private modeTime = 0;
  /** Seconds spent waiting at the current line. */
  private waited = 0;
  private lineId: string | null = null;
  private dodgeHeld = false;
  private wantDodge = false;
  private last: Vec2 | null = null;
  private guardSeen = new Map<string, Vec2>();
  private guardVel = new Map<string, Vec2>();
  private guardAge = 0;

  constructor(private readonly rng: () => number = Math.random) {}

  think(s: PatinteroState, dt: number): InputCommand {
    const r = s.runner;
    // Sent home after a tag: start over.
    if (this.last && distance(this.last, r) > 1.5) this.reset();
    this.last = { x: r.x, z: r.z };

    const skill = runnerSkillFor(s.level);
    const dir = s.phase === 'going' ? 1 : -1;
    const ahead = linesAhead(s);
    const line = ahead[0] ?? null;
    const second = ahead[1] ?? null;
    if (line?.id !== this.lineId) {
      this.lineId = line?.id ?? null;
      this.mode = 'approach';
      this.modeTime = 0;
      this.waited = 0;
      this.feintsUsed = 0;
    }

    this.modeTime += dt;
    this.guardAge += dt;
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = skill.reaction;
      this.observeGuards(s);
      this.decide(s, line, second, skill, dir);
    }

    const toLine = line ? (line.lineZ - r.z) * dir : Infinity;
    let forward = 1;
    if (this.mode === 'approach' && toLine < STANDOFF + 0.6) {
      forward = clamp((toLine - STANDOFF) * 2, -0.6, 1);
      this.waited += dt;
    } else if (this.mode === 'feint') {
      forward = clamp((toLine - STANDOFF) * 2, -0.5, 0.7);
    } else if (this.mode === 'retreat') {
      forward = -0.85;
    } else if (this.mode === 'break' && line && s.dodge.active === 0 && toLine > 0.6 && Math.abs(this.lane - r.x) > 1.8) {
      // Cutting across to the open lane: prioritize lateral separation before charging the line.
      forward = 0.45;
    }

    let lateral = clamp((this.lane - r.x) * 1.8, -1, 1);
    const patotot = s.guards.find((g) => g.id === PATOTOT_ID);
    if (
      patotot &&
      s.dodge.active === 0 &&
      Math.abs(patotot.pos.z - r.z) < 2.0 &&
      Math.abs(r.x) < 1.15
    ) {
      lateral = Math.sign(r.x || this.lane) || 1;
    }
    const move = normalize({ x: lateral, z: forward * dir });

    const dodge = this.wantDodge && !this.dodgeHeld;
    this.dodgeHeld = dodge;
    if (dodge) this.wantDodge = false;

    const sprint = this.shouldSprint(s, toLine);
    return { ...IDLE_INPUT, move, sprint, dodge };
  }

  private shouldSprint(s: PatinteroState, toLine: number): boolean {
    if (s.stamina.exhausted || s.stamina.value < 0.15) return false;
    if (this.mode === 'break' || this.mode === 'retreat') return true;
    return toLine > 4.5 && s.stamina.value > 0.65;
  }

  private observeGuards(s: PatinteroState): void {
    const dt = this.guardAge;
    for (const g of s.guards) {
      const prev = this.guardSeen.get(g.id);
      if (prev && dt > 0) {
        this.guardVel.set(g.id, {
          x: clamp((g.pos.x - prev.x) / dt, -MAX_GUARD_SPEED, MAX_GUARD_SPEED),
          z: clamp((g.pos.z - prev.z) / dt, -MAX_GUARD_SPEED, MAX_GUARD_SPEED),
        });
      } else {
        this.guardVel.set(g.id, { x: 0, z: 0 });
      }
      this.guardSeen.set(g.id, { x: g.pos.x, z: g.pos.z });
    }
    this.guardAge = 0;
  }

  /** Scores candidate lanes across the court using front guard momentum, patotot danger, and next-line lookahead. */
  private pickBestLane(
    s: PatinteroState,
    first: Guard,
    second: Guard | null,
    skill: RunnerSkill,
    avoidX?: number,
  ): number {
    const r = s.runner;
    const hw = COURT.halfWidth;
    const gVel = this.guardVel.get(first.id)?.x ?? 0;
    const gProjX = clamp(first.pos.x + gVel * skill.momentumRead, -hw, hw);

    const patotot = s.guards.find((g) => g.id === PATOTOT_ID);
    const patVelZ = patotot ? (this.guardVel.get(patotot.id)?.z ?? 0) : 0;
    const patProjZ = patotot ? clamp(patotot.pos.z + patVelZ * 0.35, COURT.startZ, COURT.endZ) : 0;
    const inCourt = r.z > COURT.startZ - 1 && r.z < COURT.endZ + 1;
    const patDistZ = patotot && inCourt ? Math.abs(patProjZ - r.z) : Infinity;

    let bestLane: number = CANDIDATE_LANES[0];
    let bestScore = -Infinity;

    for (const x of CANDIDATE_LANES) {
      let score = Math.min(Math.abs(x - gProjX), 3.2) * 1.4 + Math.min(Math.abs(x - first.pos.x), 3.2) * 0.6;

      if (patDistZ < PATOTOT_DANGER) {
        const danger = 1 - patDistZ / PATOTOT_DANGER;
        if (Math.abs(x) < 0.9) score -= 4.0 * danger;
        if (r.x * x < -0.05) score -= 3.2 * danger;
      }

      if (second) {
        score += Math.min(Math.abs(x - second.pos.x), 3.0) * skill.lookahead;
      }

      score -= Math.abs(x - r.x) * 0.22;
      if (avoidX !== undefined && Math.abs(x - avoidX) < 0.85) score -= 1.6;

      if (score > bestScore) {
        bestScore = score;
        bestLane = x;
      }
    }
    return bestLane;
  }

  /** Re-reads the lines ahead: picks a dynamic lane, feints, breaks, or retreats if trapped. */
  private decide(s: PatinteroState, line: Guard | null, second: Guard | null, skill: RunnerSkill, dir: number): void {
    if (!line) {
      this.setMode('break');
      return;
    }
    const r = s.runner;
    const toLine = (line.lineZ - r.z) * dir;
    const guardVx = this.guardVel.get(line.id)?.x ?? 0;

    if (this.mode === 'retreat') {
      this.lane = this.pickBestLane(s, line, second, skill);
      const wideOpen = Math.abs(r.x - line.pos.x) >= skill.gap + 0.3;
      if (toLine >= RETREAT_DIST || this.modeTime >= RETREAT_MAX || wideOpen) {
        this.setMode('approach');
      }
      return;
    }

    if (this.mode === 'feint') {
      if (this.modeTime < FEINT_MIN) return;
      const guardBit =
        (this.feintLane - line.pos.x) * guardVx > 0.6 || Math.abs(line.pos.x - this.feintLane) < 1.1;
      if (!guardBit && this.modeTime < FEINT_MAX) return;

      const cutLane = this.pickBestLane(s, line, second, skill, this.feintLane);
      if (!guardBit && this.feintsUsed < 2 && this.rng() < skill.doubleFeintChance) {
        this.feintLane = cutLane;
        this.lane = cutLane;
        this.feintsUsed += 1;
        this.setMode('feint');
        return;
      }
      this.lane = cutLane;
      this.setMode('break');
      const cutBack = Math.sign(cutLane - line.pos.x) !== Math.sign(this.feintLane - line.pos.x);
      if (cutBack && Math.abs(r.x - line.pos.x) < 1.8 && this.rng() < skill.dodgeChance) {
        this.wantDodge = true;
      }
      return;
    }

    if (this.mode === 'break') {
      if (s.dodge.active === 0 && toLine > 0.35 && toLine < 1.25 && Math.abs(r.x - line.pos.x) < CLEAR) {
        const escape = this.pickBestLane(s, line, second, skill, r.x);
        const canDodge = s.dodge.cooldown === 0 && this.safeToCrossCenter(s, escape);
        if (canDodge && Math.abs(escape - line.pos.x) >= CLEAR * 1.1 && this.rng() < Math.max(0.5, skill.dodgeChance)) {
          this.lane = escape;
          this.wantDodge = true;
        } else {
          this.lane = escape;
          this.setMode('retreat');
        }
      }
      return;
    }

    // Approach mode
    const best = this.pickBestLane(s, line, second, skill);
    const currentGap = Math.abs(line.pos.x - r.x);
    if (toLine > STANDOFF + 0.7) {
      this.lane = best;
      return;
    }

    const gap = Math.abs(line.pos.x - best);
    if ((gap >= skill.gap && Math.abs(r.x - best) < 1.2) || this.waited > skill.patience) {
      this.lane = best;
      this.setMode('break');
      if (currentGap < skill.gap && this.safeToCrossCenter(s, best)) {
        this.wantDodge = this.waited > skill.patience || this.rng() < skill.dodgeChance;
      }
      return;
    }

    if (this.feintsUsed === 0 && this.rng() < skill.feintChance * skill.reaction * 3.2) {
      this.feintLane = best;
      this.lane = best;
      this.feintsUsed = 1;
      this.setMode('feint');
      return;
    }

    this.lane = best;
  }

  private safeToCrossCenter(s: PatinteroState, targetX: number): boolean {
    if (s.runner.x * targetX >= 0) return true;
    const patotot = s.guards.find((g) => g.id === PATOTOT_ID);
    const inCourt = s.runner.z > COURT.startZ && s.runner.z < COURT.endZ;
    return !patotot || !inCourt || Math.abs(patotot.pos.z - s.runner.z) > 2.4;
  }

  private setMode(mode: Mode): void {
    this.mode = mode;
    this.modeTime = 0;
  }

  private reset(): void {
    this.mode = 'approach';
    this.modeTime = 0;
    this.lineId = null;
    this.waited = 0;
    this.feintsUsed = 0;
    this.wantDodge = false;
    this.guardSeen.clear();
    this.guardVel.clear();
    this.guardAge = 0;
  }
}
