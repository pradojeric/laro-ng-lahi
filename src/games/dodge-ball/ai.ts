import type { Vec2 } from '../../core/types';
import { clamp, distance, length, normalize, scale, sub } from '../../core/vec2';
import {
  COURT,
  type ActionSlot,
  type DodgeBallInput,
  type DodgeBallState,
  type Dodger,
  type ThrowKind,
} from './types';

function emptyInput(): DodgeBallInput {
  return {
    move: { x: 0, z: 0 },
    action: false,
    throwHeld: false,
    aim: null,
    sprint: false,
    dodge: false,
    trigger: null,
  };
}

function throwKindToSlot(kind: ThrowKind): ActionSlot {
  if (kind === 'high') return 'slot1';
  if (kind === 'low') return 'slot2';
  return 'slot3';
}

function counterSlotFor(kind: ThrowKind): ActionSlot {
  if (kind === 'high') return 'slot1'; // Duck
  if (kind === 'low') return 'slot2';  // Jump
  return 'slot3';                      // Dash
}

/** AI controller for a baseline thrower (both baselines in Dodger mode, north partner in Thrower mode). */
export class ThrowerBrain {
  private holdTimer = 0.7;
  private throwIndex = 0;

  constructor(public readonly id: string) {}

  think(state: DodgeBallState, dt: number): DodgeBallInput {
    const out = emptyInput();
    const me = state.throwers.find((t) => t.id === this.id);
    if (!me) return out;

    const alive = state.dodgers.filter((d) => !d.out);
    if (alive.length === 0) return out;

    // Pick a target dodger (prefer the player slightly in Dodger mode so the action stays engaging).
    const player = alive.find((d) => d.isPlayer);
    const target: Dodger =
      player && (this.throwIndex % 3 !== 2 || alive.length === 1)
        ? player
        : alive[this.throwIndex % alive.length];

    // Track horizontally toward the incoming ball or target dodger.
    let desiredX = target.pos.x;
    if (state.ball.phase === 'flying' && state.ball.fromId !== this.id) {
      desiredX = clamp(state.ball.pos.x, -COURT.halfW + 1, COURT.halfW - 1);
    } else if (state.ball.phase === 'returning' && state.ball.targetThrowerId === this.id) {
      desiredX = clamp(state.ball.pos.x, -COURT.halfW + 1, COURT.halfW - 1);
    }

    const dx = desiredX - me.pos.x;
    if (Math.abs(dx) > 0.35) {
      out.move = { x: Math.sign(dx), z: 0 };
    }
    out.aim = { x: target.pos.x, z: target.pos.z };

    // Only throw when holding the ball.
    if (state.ball.phase === 'held' && state.ball.holderId === this.id) {
      this.holdTimer -= dt;
      if (this.holdTimer <= 0) {
        const pattern: ThrowKind[] = ['high', 'low', 'fast', 'low', 'high'];
        let chosen = pattern[this.throwIndex % pattern.length];
        if (chosen === 'fast' && me.cooldowns.fast > 0) chosen = 'high';
        out.trigger = throwKindToSlot(chosen);
        this.throwIndex += 1;

        // Slightly faster pace as the 60s round progresses.
        const pace = Math.max(0.45, 0.95 - state.elapsed * 0.007);
        this.holdTimer = pace;
      }
    } else {
      // Reset brief pause so thrower doesn't fire on the exact frame they catch the ball.
      this.holdTimer = Math.max(this.holdTimer, state.playerRole === 'dodger' ? 0.55 : 0.72);
    }

    return out;
  }
}

/** AI controller for a center-zone dodger (teammates in Dodger mode, opponents in Thrower mode). */
export class DodgerBrain {
  private wanderTimer = 0;
  private wanderTarget: Vec2;
  private reactedThrowId = -1;
  private reactionCount = 0;

  constructor(
    public readonly id: string,
    private readonly seed: number,
  ) {
    this.wanderTarget = { x: (seed - 1) * 2.4, z: (seed % 2 === 0 ? -1.4 : 1.4) };
  }

  think(state: DodgeBallState, dt: number): DodgeBallInput {
    const out = emptyInput();
    const me = state.dodgers.find((d) => d.id === this.id);
    if (!me || me.out) return out;

    const b = state.ball;

    // React to an incoming flying ball headed near this dodger.
    if (b.phase === 'flying' && length(b.vel) > 0.1) {
      const toMe = sub(me.pos, b.pos);
      const velDir = normalize(b.vel);
      const along = toMe.x * velDir.x + toMe.z * velDir.z;
      if (along > 0 && along < 6.2) {
        const closestPt = { x: b.pos.x + velDir.x * along, z: b.pos.z + velDir.z * along };
        const perpDist = distance(me.pos, closestPt);
        if (perpDist < 1.35) {
          // Sidestep perpendicular to the ball trajectory.
          const sideSign = (me.pos.x - closestPt.x) >= 0 ? 1 : -1;
          const perp = normalize({ x: -velDir.z * sideSign, z: velDir.x * sideSign });
          out.move = perp;

          // Attempt an evasion move when the ball gets close (imperfect accuracy in Thrower mode so the player can score!).
          const triggerDist = b.kind === 'fast' ? 4.4 : 3.4;
          const throwKey = Math.round(state.elapsed * 2) + (b.fromId === 'south-thrower' ? 1000 : 0);
          if (along < triggerDist && this.reactedThrowId !== throwKey) {
            this.reactedThrowId = throwKey;
            this.reactionCount += 1;
            const smart = state.playerRole === 'dodger'
              ? (this.reactionCount + this.seed) % 3 !== 0
              : (this.reactionCount + this.seed) % 4 === 0; // Fairly hittable in Thrower mode
            if (smart) {
              out.trigger = counterSlotFor(b.kind);
            } else if ((this.reactionCount + this.seed) % 2 === 0) {
              // Occasionally picks the wrong evasion (e.g. ducks a low throw) for fun visual variety!
              out.trigger = b.kind === 'high' ? 'slot2' : 'slot1';
            }
          }
          return out;
        }
      }
    }

    // Otherwise roam smoothly within the center zone.
    this.wanderTimer -= dt;
    if (this.wanderTimer <= 0 || distance(me.pos, this.wanderTarget) < 0.7) {
      this.wanderTimer = 1.4 + ((this.seed * 0.43 + state.elapsed * 0.17) % 1.2);
      const angle = state.elapsed * 1.3 + this.seed * 2.1;
      this.wanderTarget = {
        x: clamp(Math.cos(angle) * 4.5, -COURT.dodgerHalfW + 1, COURT.dodgerHalfW - 1),
        z: clamp(Math.sin(angle * 0.8) * 3.8, -COURT.dodgerHalfD + 1, COURT.dodgerHalfD - 1),
      };
    }

    const toTarget = sub(this.wanderTarget, me.pos);
    if (length(toTarget) > 0.3) {
      out.move = scale(normalize(toTarget), 0.78);
    }
    return out;
  }
}
