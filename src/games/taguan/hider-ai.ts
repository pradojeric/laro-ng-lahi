import { IDLE_INPUT, type InputCommand, type Vec2 } from '../../core/types';
import { angleDiff, angleOf, directionTo, distance, sub } from '../../core/vec2';
import { ramp } from '../../core/scoring';
import { segmentBlocked } from '../../entities/collision';
import type { NavGrid } from '../../entities/nav-grid';
import { BASE, OBSTACLE_BOXES } from './map';
import { inCover, MAX_LEVEL, seekerTuning, TUNING, type TaguanState } from './sim';

/** A walk of this many meters takes about this long, counting a burst of sprint at the start. */
const RUN_SPEED = TUNING.hiderSpeed * 1.1;
/** Hiding spots must be at least this far from base, so a later save counts. */
const MIN_SPOT_DISTANCE = TUNING.leaveDistance + 1;

export interface HiderSkill {
  /** Seconds between re-reading the seeker. */
  reaction: number;
  /** Extra radians either side of the seeker's cone that already count as danger. */
  caution: number;
  /** Seconds of head start it wants over the seeker before dashing for base. */
  dashMargin: number;
  /** 0..1: preference for spots by a hedge or crates, where it can crouch. */
  coverPreference: number;
  /** Whether it sprints to its first spot during the count. */
  sprintsWhileCounting: boolean;
}

export function hiderSkillFor(level: number): HiderSkill {
  return {
    reaction: ramp(level, MAX_LEVEL, 0.5, 0.15),
    caution: ramp(level, MAX_LEVEL, 0.2, 0.6),
    dashMargin: ramp(level, MAX_LEVEL, 2, 0.4),
    coverPreference: ramp(level, MAX_LEVEL, 0.3, 0.9),
    sprintsWhileCounting: level < 2,
  };
}

/** Whether a seeker standing at base could see p, given a clear line, by just turning around. */
const visibleFromBase = (s: TaguanState, p: Vec2): boolean =>
  distance(p, BASE) <= seekerTuning(s).visionRange + TUNING.baseRadius + 0.25 && !segmentBlocked(BASE, p, OBSTACLE_BOXES);

const pathLength = (from: Vec2, path: readonly Vec2[]): number => {
  let total = 0;
  let at = from;
  for (const p of path) {
    total += distance(at, p);
    at = p;
  }
  return total;
};

/**
 * Each computer hider has its own route. During the count it runs to a hiding spot
 * far enough from base. While seeking it watches the seeker: it stays crouched in cover,
 * slips to a spot out of view when the seeker's cone comes its way, and dashes for base
 * when it can get there first. Once spotted it races for base.
 */
export class HiderBrain {
  private path: Vec2[] = [];
  private dest: Vec2 | null = null;
  private timer = 0;
  private dashing = false;

  constructor(
    private readonly nav: NavGrid,
    private readonly spots: readonly Vec2[],
    private readonly rng: () => number = Math.random,
    private readonly index = 0,
    private readonly reserved: Vec2[] = [],
  ) {}

  /** Where it's heading, for tests and debugging. */
  get destination(): Vec2 | null {
    return this.dest;
  }

  think(s: TaguanState, dt: number): InputCommand {
    if (s.phase === 'over' || s.hiders[this.index].outcome || (s.runner && s.runner !== s.hiders[this.index])) return IDLE_INPUT;
    const me = s.hiders[this.index].pos;
    const skill = hiderSkillFor(s.level);

    if (s.phase === 'counting') {
      if (!this.dest) {
        const spot = this.pickStartSpot(s, skill);
        this.reserved.push(spot);
        this.goTo(me, spot);
      }
      return this.follow(me, skill.sprintsWhileCounting);
    }
    if (s.phase === 'racing') {
      if (!this.dashing) this.dash(me);
      return this.follow(me, true);
    }

    this.timer -= dt;
    if (this.timer <= 0 && !this.dashing) {
      this.timer = skill.reaction;
      this.decide(s, skill);
    }
    return this.follow(me, this.dashing || distance(me, s.seeker.pos) < 4);
  }

  /** Re-reads the seeker: dash for base, slip away from its cone, or keep still. */
  private decide(s: TaguanState, skill: HiderSkill): void {
    const me = s.hiders[this.index].pos;
    if (s.hiders[this.index].leftBase && this.canBeatToBase(s, skill)) {
      this.dash(me);
      return;
    }
    if (this.path.length > 0) return;
    if (distance(s.seeker.pos, BASE) > TUNING.baseRadius && this.inDanger(s, me, skill) && !s.hiders[this.index].hidden) {
      const away = this.pickEscapeSpot(s);
      if (away) this.goTo(me, away);
    }
  }

  /** Whether the seeker is looking roughly this way, close enough to see, with nothing in between. */
  private inDanger(s: TaguanState, p: Vec2, skill: HiderSkill): boolean {
    const { visionRange, visionHalfAngle } = seekerTuning(s);
    const to = sub(p, s.seeker.pos);
    const d = distance(p, s.seeker.pos);
    if (d < 3) return true;
    if (d > visionRange + 2) return false;
    if (Math.abs(angleDiff(s.seeker.facing, angleOf(to))) > visionHalfAngle + skill.caution) return false;
    return !segmentBlocked(s.seeker.pos, p, OBSTACLE_BOXES);
  }

  private canBeatToBase(s: TaguanState, skill: HiderSkill): boolean {
    const mine = pathLength(s.hiders[this.index].pos, this.nav.findPath(s.hiders[this.index].pos, BASE)) / RUN_SPEED;
    const seeker = distance(s.seeker.pos, BASE) / seekerTuning(s).seekerRaceSpeed;
    return mine + skill.dashMargin < seeker;
  }

  /** A spot far enough from base and reachable before the count ends; cover-loving at higher levels. */
  private pickStartSpot(s: TaguanState, skill: HiderSkill): Vec2 {
    const far = this.spots.filter((p) => distance(p, BASE) >= MIN_SPOT_DISTANCE && !visibleFromBase(s, p));
    const reachable = far.filter((p) => distance(s.hiders[this.index].pos, p) / RUN_SPEED < s.countLeft - 0.5);
    const candidates = reachable.length > 0 ? reachable : far;
    const spread = candidates.filter(p => this.reserved.every(q => distance(p, q) >= 4));
    const pool = spread.length ? spread : candidates.filter(p => !this.reserved.includes(p));
    const covered = pool.filter((p) => inCover(p));
    const choices = covered.length > 0 && this.rng() < skill.coverPreference ? covered : pool;
    return choices[Math.floor(this.rng() * choices.length)] ?? { x: MIN_SPOT_DISTANCE, z: MIN_SPOT_DISTANCE };
  }

  /** The nearest spot the seeker can't see from where it stands, and not toward it. */
  private pickEscapeSpot(s: TaguanState): Vec2 | null {
    const me = s.hiders[this.index].pos;
    const seekerDist = distance(me, s.seeker.pos);
    let best: Vec2 | null = null;
    for (const p of this.spots) {
      if (distance(p, BASE) < MIN_SPOT_DISTANCE || distance(p, me) < 1 || visibleFromBase(s, p)) continue;
      if (distance(p, s.seeker.pos) < seekerDist) continue;
      if (!segmentBlocked(s.seeker.pos, p, OBSTACLE_BOXES)) continue;
      if (!best || distance(p, me) < distance(best, me)) best = p;
    }
    return best;
  }

  private dash(me: Vec2): void {
    this.dashing = true;
    this.goTo(me, BASE);
  }

  private goTo(me: Vec2, to: Vec2): void {
    this.dest = { x: to.x, z: to.z };
    this.path = this.nav.findPath(me, to);
  }

  /** Walks the path; once there, crouches if it's in cover. */
  private follow(me: Vec2, sprint: boolean): InputCommand {
    while (this.path.length > 0 && distance(me, this.path[0]) < 0.25) this.path.shift();
    if (this.path.length === 0) return { ...IDLE_INPUT, action: inCover(me) };
    return { ...IDLE_INPUT, move: directionTo(me, this.path[0]), sprint };
  }
}
