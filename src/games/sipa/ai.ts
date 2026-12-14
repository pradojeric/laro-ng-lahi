import { IDLE_INPUT, type InputCommand, type Vec2 } from '../../core/types';
import { clamp, directionTo, distance } from '../../core/vec2';
import { ramp } from '../../core/scoring';
import { kickWindowOf, MAX_LEVEL, predictLanding, STREET, TUNING, type SipaState } from './sim';

/** Distance the AI keeps from the player while waiting for a pass. */
const SPACING = 4;

export interface DuelAiTuning {
  /** Horizontal landing-spot estimation error (meters). */
  aimJitter: number;
  /** Probability of waiting for the sweet-spot window instead of kicking early on 'good'. */
  sweetBias: number;
  /** Distance from landing spot above which the AI sprints. */
  sprintThreshold: number;
  /** Seconds between refreshing the AI's slight human-like offset. */
  rethinkEvery: number;
  /** Probability of passing to open space away from the player instead of straight at them. */
  sneakyPass: number;
}

export function duelAiTuningFor(level: number): DuelAiTuning {
  return {
    aimJitter: ramp(level, MAX_LEVEL, 0.72, 0.16),
    sweetBias: ramp(level, MAX_LEVEL, 0.35, 0.85),
    sprintThreshold: ramp(level, MAX_LEVEL, 2.2, 1.25),
    rethinkEvery: ramp(level, MAX_LEVEL, 0.65, 0.28),
    sneakyPass: ramp(level, MAX_LEVEL, 0.25, 0.9),
  };
}

/** Computer opponent for the 1v1 street Sipa Duel. */
export class DuelAiBrain {
  private rng: number;
  private offsetX = 0;
  private offsetZ = 0;
  private rethinkTimer = 0;
  private preferSweet = true;
  private wasHoldingKick = false;
  private sneaky = false;

  constructor(seed = 4242) {
    this.rng = seed >>> 0 || 1;
  }

  private rand(): number {
    this.rng = (Math.imul(1664525, this.rng) + 1013904223) >>> 0;
    return this.rng / 4294967296;
  }

  think(s: Readonly<SipaState>, dt: number): InputCommand {
    const ai = s.ai;
    if (!ai || s.over) return IDLE_INPUT;

    const tuning = duelAiTuningFor(s.level);
    this.rethinkTimer -= dt;
    if (this.rethinkTimer <= 0) {
      this.rethinkTimer = tuning.rethinkEvery;
      this.offsetX = (this.rand() * 2 - 1) * tuning.aimJitter;
      this.offsetZ = (this.rand() * 2 - 1) * tuning.aimJitter * 0.6;
      this.preferSweet = this.rand() < tuning.sweetBias;
      this.sneaky = this.rand() < tuning.sneakyPass;
    }

    const { sipa } = s;
    const landing = predictLanding(sipa, s.wind, STREET);
    const myTurn = sipa.possessionSide === 'ai';
    const chasing = myTurn && sipa.state === 'air';
    const maxX = STREET.halfWidth - 0.6;
    const maxZ = STREET.halfDepth - 0.6;

    let target: Vec2;
    if (chasing) {
      target = {
        x: clamp(landing.pos.x + this.offsetX, -maxX, maxX),
        z: clamp(landing.pos.z + this.offsetZ, -maxZ, maxZ),
      };
    } else if (sipa.state === 'serve' && myTurn) {
      target = ai.pos;
    } else {
      target = this.spacingSpot(s);
    }

    const distToTarget = distance(ai.pos, target);
    let move: Vec2 = distToTarget > 0.16 ? directionTo(ai.pos, target) : { x: 0, z: 0 };
    const sprint = chasing && distToTarget > tuning.sprintThreshold;

    // Decide whether to kick this tick.
    let kick = false;
    if (chasing && ai.kickCooldown <= 0) {
      const horizDist = distance(ai.pos, sipa.pos);
      const win = kickWindowOf(sipa);
      if (horizDist <= TUNING.kickRadius * 0.96) {
        if (win === 'sweet') {
          kick = true;
        } else if (win === 'good') {
          // If preferring sweet-spot and sipa is still above sweetMaxY, wait for it to drop into sweet;
          // if it's already below sweetMinY (emergency low save) or not waiting, kick now!
          const emergencyLow = sipa.y < TUNING.sweetMinY;
          if (emergencyLow || !this.preferSweet) {
            kick = true;
          }
        }
      }
    }

    // Release kick for at least one tick between presses so edge-trigger always fires cleanly.
    if (kick && this.wasHoldingKick) {
      kick = false;
    }
    this.wasHoldingKick = kick;

    // On the kick tick: 1st kick sets toward the middle of the street; 2nd kick passes.
    if (kick) {
      if (sipa.sideTouches + 1 < TUNING.duelKicksPerSide) {
        move = { x: clamp(-ai.pos.x * 0.35, -0.5, 0.5), z: clamp(-ai.pos.z * 0.05, -0.3, 0.3) };
      } else {
        // No input passes straight at the player; a sneaky pass aims at open space away from them.
        move = this.sneaky ? this.openSpaceDir(s) : { x: 0, z: 0 };
      }
    }

    return {
      move,
      action: kick,
      throwHeld: false,
      aim: null,
      sprint,
      dodge: false,
    };
  }

  /** Where to wait while it's the player's turn: ~SPACING m from them along the street, away from the end walls. */
  private spacingSpot(s: Readonly<SipaState>): Vec2 {
    const ai = s.ai!;
    const p = s.player.pos;
    const maxZ = STREET.halfDepth - 1.5;
    let sign = Math.sign(ai.pos.z - p.z) || -1;
    if (Math.abs(p.z + sign * SPACING) > maxZ) sign = -sign;
    return {
      x: clamp(-p.x * 0.3, -(STREET.halfWidth - 1), STREET.halfWidth - 1),
      z: clamp(p.z + sign * SPACING, -maxZ, maxZ),
    };
  }

  /** Pass direction whose landing spot (inside the street) is farthest from the player. */
  private openSpaceDir(s: Readonly<SipaState>): Vec2 {
    const ai = s.ai!;
    const dist = TUNING.duelPassGoodDist;
    const maxX = STREET.halfWidth - 1.1;
    const maxZ = STREET.halfDepth - 1.1;
    let best: Vec2 = { x: 0, z: 0 };
    let bestScore = -Infinity;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const dir: Vec2 = { x: Math.cos(a), z: Math.sin(a) };
      const landing: Vec2 = {
        x: clamp(ai.pos.x + dir.x * dist, -maxX, maxX),
        z: clamp(ai.pos.z + dir.z * dist, -maxZ, maxZ),
      };
      const score = distance(landing, s.player.pos);
      if (score > bestScore) {
        bestScore = score;
        best = dir;
      }
    }
    return best;
  }
}
