import { IDLE_INPUT, type InputCommand, type Vec2 } from '../../../core/types';
import { clamp, directionTo, distance } from '../../../core/vec2';
import { ramp } from '../../../core/scoring';
import { duelAiTuningFor } from '../ai';
import { kickWindowOf, predictLanding } from '../shuttle';
import { MAX_LEVEL, TUNING } from '../sim';
import { actorById, aliveActors, RUMBLE_COURT, RUMBLE_TUNING, type RumbleActor, type RumbleState } from './sim';

export interface RumbleAiTuning {
  /** Seconds before a rival starts moving after a pass is sent its way. */
  reaction: number;
  /** Chance per received pass of misjudging the landing spot and dropping it. */
  fumbleChance: number;
}

/** Human-like mistakes by skill, so rivals can be knocked out. */
export function rumbleAiTuningFor(skill: number): RumbleAiTuning {
  return {
    reaction: ramp(skill, MAX_LEVEL, 0.38, 0.14),
    fumbleChance: ramp(skill, MAX_LEVEL, 0.16, 0.04),
  };
}

/** Extra misjudgment chance for a sharp (sweet-spot) pass and for each wind level, so both end rallies. */
export function fumbleChanceFor(skill: number, sweetPass: boolean, windLevel: number): number {
  return rumbleAiTuningFor(skill).fumbleChance + (sweetPass ? 0.04 : 0) + windLevel * 0.02;
}

/** Ring-slot position for the k-th of n players still in: a loose oval around the court center that shrinks as players go out. */
export function ringSlot(k: number, n: number): Vec2 {
  const r = ramp(n, 6, 2.6, 5.2);
  const a = (k / n) * Math.PI * 2;
  return {
    x: clamp(Math.sin(a) * r, -(RUMBLE_COURT.halfWidth - 1.5), RUMBLE_COURT.halfWidth - 1.5),
    z: clamp(Math.cos(a) * r * 1.3, -(RUMBLE_COURT.halfDepth - 1.5), RUMBLE_COURT.halfDepth - 1.5),
  };
}

/** Computer rival for the Sipa Royal Rumble; one brain per rival, using that rival's fixed skill. */
export class RumbleAiBrain {
  private rng: number;
  private offsetX = 0;
  private offsetZ = 0;
  private rethinkTimer = 0;
  private preferSweet = true;
  private wasHoldingKick = false;
  /** Detects the start of a new receive (a pass or serve coming to this rival). */
  private receiving = false;
  private reactionLeft = 0;
  private fumbleOffset: Vec2 | null = null;

  constructor(private readonly id: string, seed = 4242) {
    this.rng = seed >>> 0 || 1;
  }

  private rand(): number {
    this.rng = (Math.imul(1664525, this.rng) + 1013904223) >>> 0;
    return this.rng / 4294967296;
  }

  think(s: Readonly<RumbleState>, dt: number): InputCommand {
    const me = actorById(s, this.id);
    if (!me || !me.alive || s.over) return IDLE_INPUT;
    const tuning = duelAiTuningFor(me.skill);
    this.rethinkTimer -= dt;
    if (this.rethinkTimer <= 0) {
      this.rethinkTimer = tuning.rethinkEvery;
      this.offsetX = (this.rand() * 2 - 1) * tuning.aimJitter;
      this.offsetZ = (this.rand() * 2 - 1) * tuning.aimJitter * 0.6;
      this.preferSweet = this.rand() < tuning.sweetBias;
    }

    const { sipa } = s;
    const myTurn = sipa.turn === me.id;
    const chasing = myTurn && sipa.state === 'air';
    this.updateReceive(s, me, chasing, dt);
    let target: Vec2;
    if (chasing && this.reactionLeft > 0) {
      target = me.pos;
    } else if (chasing) {
      const landing = predictLanding(sipa, s.wind, RUMBLE_COURT);
      const miss = this.fumbleOffset ?? { x: 0, z: 0 };
      target = { x: landing.pos.x + this.offsetX + miss.x, z: landing.pos.z + this.offsetZ + miss.z };
    } else if (myTurn) {
      target = me.pos;
    } else {
      const alive = aliveActors(s);
      target = ringSlot(alive.indexOf(me), alive.length);
    }

    const distToTarget = distance(me.pos, target);
    let move: Vec2 = distToTarget > 0.16 ? directionTo(me.pos, target) : { x: 0, z: 0 };
    const sprint = chasing && distToTarget > tuning.sprintThreshold;

    let kick = false;
    if (chasing && !this.fumbleOffset && me.kickCooldown <= 0 && distance(me.pos, sipa.pos) <= TUNING.kickRadius * 0.96) {
      const win = kickWindowOf(sipa);
      if (win === 'sweet') kick = true;
      else if (win === 'good' && (sipa.y < TUNING.sweetMinY || !this.preferSweet)) kick = true;
    }
    if (kick && this.wasHoldingKick) kick = false;
    this.wasHoldingKick = kick;

    if (kick) {
      if (sipa.touches + 1 < RUMBLE_TUNING.kicksPerTurn) {
        // Set kick: nudge back toward the middle of the court.
        move = { x: clamp(-me.pos.x * 0.1, -0.4, 0.4), z: clamp(-me.pos.z * 0.08, -0.4, 0.4) };
      } else {
        const to = this.chooseTarget(s, me);
        move = to ? directionTo(me.pos, to.pos) : { x: 0, z: 0 };
      }
    }

    return { move, action: kick, throwHeld: false, aim: null, sprint, dodge: false };
  }

  /** On a new receive (a pass or serve toss coming in), roll reaction delay and a possible misjudgment. */
  private updateReceive(s: Readonly<RumbleState>, me: RumbleActor, chasing: boolean, dt: number): void {
    const newReceive = chasing && s.sipa.touches === 0;
    if (newReceive && !this.receiving) {
      const t = rumbleAiTuningFor(me.skill);
      this.reactionLeft = s.sipa.lastTouch === null ? 0 : t.reaction;
      if (s.sipa.lastTouch !== null && this.rand() < fumbleChanceFor(me.skill, s.sipa.sweetShot, s.windLevel)) {
        const a = this.rand() * Math.PI * 2;
        this.fumbleOffset = { x: Math.cos(a) * 2.2, z: Math.sin(a) * 2.2 };
      } else {
        this.fumbleOffset = null;
      }
    }
    if (!newReceive) this.fumbleOffset = null;
    this.receiving = newReceive;
    this.reactionLeft = Math.max(0, this.reactionLeft - dt);
  }

  /** Random player still in; skilled rivals more often pick whoever is farthest away. */
  private chooseTarget(s: Readonly<RumbleState>, me: RumbleActor): RumbleActor | null {
    const others = aliveActors(s).filter((a) => a.id !== me.id);
    if (others.length === 0) return null;
    if (this.rand() < ramp(me.skill, MAX_LEVEL, 0.15, 0.75)) {
      return others.reduce((far, a) => (distance(me.pos, a.pos) > distance(me.pos, far.pos) ? a : far));
    }
    return others[Math.floor(this.rand() * others.length)];
  }
}
