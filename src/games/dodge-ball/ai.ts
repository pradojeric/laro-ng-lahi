import type { Vec2 } from '../../core/types';
import { clamp, distance, length, normalize, scale, sub } from '../../core/vec2';
import {
  COURT,
  type ActionSlot,
  type DodgeBallInput,
  type DodgeBallState,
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
  private targetId = '';

  constructor(public readonly id: string, private level = 1, private random = Math.random) {}

  think(state: DodgeBallState, dt: number): DodgeBallInput {
    const out = emptyInput();
    const me = state.throwers.find((t) => t.id === this.id);
    if (!me) return out;

    const alive = state.dodgers.filter((d) => !d.out);
    if (alive.length === 0) return out;

    let target = alive.find(d => d.id === this.targetId);
    if (!target) {
      const player = alive.find(d => d.isPlayer);
      target = player && this.random() < 0.45 ? player : alive[Math.floor(this.random() * alive.length)];
      this.targetId = target.id;
    }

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
        const difficulty = state.playerRole === 'thrower' ? 1 : this.level;
        const error = [1.35, 0.4, 0.08][difficulty];
        out.aim.x += (this.random() * 2 - 1) * error;
        let chosen: ThrowKind = this.random() < 0.35 ? 'fast' : this.random() < 0.5 ? 'high' : 'low';
        if (chosen === 'fast' && me.cooldowns.fast > 0) chosen = 'high';
        out.charge = [0, 0.38, 0.55][difficulty];
        out.trigger = throwKindToSlot(chosen);
        this.targetId = '';
        this.holdTimer = [0.65, 0.16, 0.14][difficulty] + this.random() * 0.14;
      }
    }

    return out;
  }
}

/** AI controller for a center-zone dodger (teammates in Dodger mode, opponents in Thrower mode). */
export class DodgerBrain {
  private wanderTimer = 0;
  private wanderTarget: Vec2;
  private reactedThrowId = -1;


  constructor(
    public readonly id: string,
    private readonly seed: number,
    private level = 1,
    private random = Math.random,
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
          const opponent = state.playerRole === 'thrower';
          const level = opponent ? this.level : 2 - this.level;
          const accuracy = opponent ? [0.08, 0.22, 0.38][level] : [0.16, 0.22, 0.38][level];
          const arrival = (along - 0.84) / length(b.vel);
          if (arrival < [0.08, 0.13, 0.18][level] && this.reactedThrowId !== b.serial) {
            this.reactedThrowId = b.serial;
            if (this.random() < accuracy) {
              out.trigger = b.kind === 'high' && this.random() < 0.45 ? 'slot4' : counterSlotFor(b.kind);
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
