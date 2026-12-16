import { IDLE_INPUT, type InputCommand, type Vec2 } from '../../core/types';
import { clamp, distance } from '../../core/vec2';
import { COURT, guardLevel, tuningFor, TUNING, type Guard, type LevelTuning, type PatinteroState } from './sim';

/** Fastest the runner can go without dodging; dodges are too short to be worth leading. */
const MAX_TRACKED_SPEED = TUNING.runnerSpeed * TUNING.sprintMultiplier;

/**
 * The line guards ahead of the runner, nearest first, in the direction the runner is heading.
 * A line still counts as ahead until the runner is `margin` meters past it.
 */
export function linesAhead(s: PatinteroState, margin = 0.3): Guard[] {
  const dir = s.phase === 'going' ? 1 : -1;
  return s.guards
    .filter((g) => g.kind === 'line' && (g.lineZ - s.runner.z) * dir > -margin)
    .sort((a, b) => Math.abs(a.lineZ - s.runner.z) - Math.abs(b.lineZ - s.runner.z));
}

/**
 * Drives one guard. It re-reads the runner only every reaction period (faster at higher
 * levels), leads the runner's movement, and covers the half of its line that the guard
 * before it leaves open, so a single juke doesn't beat two lines.
 */
export class GuardBrain {
  private target = 0;
  private timer = 0;
  /** Runner position at the last re-read, for estimating velocity. */
  private seen: Vec2 | null = null;
  private seenAge = 0;
  private velocity: Vec2 = { x: 0, z: 0 };

  constructor(
    readonly guardId: string,
    /** Extra reaction delay so guards don't all move in lockstep. */
    private readonly lag: number,
  ) {}

  think(s: PatinteroState, dt: number, controlledId: string | null = null): InputCommand {
    const g = s.guards.find((x) => x.id === this.guardId);
    if (!g) return IDLE_INPUT;

    this.timer -= dt;
    this.seenAge += dt;
    if (this.timer <= 0) {
      const tune = tuningFor(guardLevel(s));
      const reaction =
        s.playerRole === 'guard' && g.kind === 'line' && linesAhead(s)[0] === g && g.id !== controlledId
          ? Math.min(tune.reaction, 0.16)
          : tune.reaction;
      this.timer = reaction + this.lag;
      this.observe(s.runner);
      this.target = this.chooseTarget(s, g, tune);
    }

    if (g.kind === 'line') {
      return { ...IDLE_INPUT, move: { x: clamp((this.target - g.pos.x) * 2.5, -1, 1), z: 0 } };
    }
    return { ...IDLE_INPUT, move: { x: 0, z: clamp((this.target - g.pos.z) * 2.5, -1, 1) } };
  }

  private observe(r: Vec2): void {
    // A jump means the runner was sent home after a tag: not movement.
    if (this.seen && this.seenAge > 0 && distance(r, this.seen) < 1.5) {
      this.velocity = {
        x: clamp((r.x - this.seen.x) / this.seenAge, -MAX_TRACKED_SPEED, MAX_TRACKED_SPEED),
        z: clamp((r.z - this.seen.z) / this.seenAge, -MAX_TRACKED_SPEED, MAX_TRACKED_SPEED),
      };
    } else {
      this.velocity = { x: 0, z: 0 };
    }
    this.seen = { x: r.x, z: r.z };
    this.seenAge = 0;
  }

  private chooseTarget(s: PatinteroState, g: Guard, tune: LevelTuning): number {
    if (s.playerRole === 'guard') return this.chooseSupportTarget(s, g, tune);

    const r = s.runner;
    const hw = COURT.halfWidth;
    if (g.kind === 'center') {
      const predicted = clamp(r.z + this.velocity.z * tune.lead, COURT.startZ, COURT.endZ);
      return Math.abs(r.x) < tune.centerAwareness ? predicted : g.pos.z;
    }

    const aware = Math.abs(r.z - g.lineZ) < tune.lineAwareness;
    const track = aware ? clamp(r.x + this.velocity.x * tune.lead, -hw, hw) : g.pos.x;
    const [first, second] = linesAhead(s);
    if (g !== second || !first) return track;

    // Second line ahead: lean toward the half the first guard leaves open. A bias, not a limit:
    // a guard pinned to one half would leave the other wide open.
    const cover = -(Math.sign(first.pos.x) || 1) * (hw / 2);
    const weight = aware ? tune.teamwork * 0.5 : tune.teamwork;
    return track + (cover - track) * weight;
  }

  /** Guard-role teammate positioning: funnel the runner toward the player without stealing tags. */
  private chooseSupportTarget(s: PatinteroState, g: Guard, tune: LevelTuning): number {
    const r = s.runner;
    const hw = COURT.halfWidth;
    const [first, second] = linesAhead(s);

    if (g.kind === 'center') {
      // Pinch the active corridor when the runner is inside the inner/mid lanes; if the runner hugs
      // the sideline, hold position instead of shadow-locking their z.
      if (Math.abs(r.x) < 2.25) {
        const pinchZ = first ? r.z * 0.65 + first.lineZ * 0.35 : r.z;
        return clamp(pinchZ, COURT.startZ, COURT.endZ);
      }
      return g.pos.z;
    }

    const aware = Math.abs(r.z - g.lineZ) < tune.lineAwareness;
    if (g === first) {
      return aware ? clamp(r.x, -hw, hw) : clamp(r.x * 0.5, -hw * 0.5, hw * 0.5);
    }
    if (g === second && first) {
      const cover = -(Math.sign(first.pos.x) || 1) * (hw * 0.5);
      if (!aware) return g.pos.x + (cover - g.pos.x) * 0.65;
      const track = clamp(r.x, -hw, hw);
      return track + (cover - track) * 0.35;
    }
    // Deeper or passed lines drift back toward center so they stay ready for the next phase.
    return aware ? clamp(r.x, -hw, hw) : 0;
  }
}
