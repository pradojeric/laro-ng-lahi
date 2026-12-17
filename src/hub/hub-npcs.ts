import * as THREE from 'three';
import type { Vec2 } from '../core/types';
import { clamp, distance } from '../core/vec2';
import { CharacterRig } from '../entities/character';
import { resolveCircle } from '../entities/collision';
import { HUB_BOUNDS, HUB_COLLIDERS, HUB_NPCS, type HubNpcSpec } from './hub-layout';

const STROLL_SPEED = 1.9;
const NPC_RADIUS = 0.34;
const PLAYER_AVOID_RADIUS = 1.35;

interface NpcActor {
  spec: HubNpcSpec;
  rig: CharacterRig;
  pos: Vec2;
  targetIdx: number;
  pauseTimer: number;
  actionTimer: number;
  facing: number;
}

/** Manages ambient barangay townsfolk (strollers, chatting neighbors, and kids playing). */
export class HubNpcs {
  private readonly actors: NpcActor[] = [];

  constructor(scene: THREE.Scene) {
    HUB_NPCS.forEach((spec, idx) => {
      const rig = new CharacterRig(spec.look);
      const start = { ...spec.points[0] };
      const facing = spec.facing ?? 0;
      rig.place(start, 0, facing);
      scene.add(rig.group);
      this.actors.push({
        spec,
        rig,
        pos: start,
        targetIdx: spec.points.length > 1 ? 1 : 0,
        pauseTimer: 0.4 + (idx % 3) * 0.6,
        actionTimer: 2.0 + (idx % 5) * 1.1,
        facing,
      });
    });
  }

  /** Returns live NPC positions for the minimap. */
  getPositions(): Vec2[] {
    return this.actors.map((a) => a.pos);
  }

  /** Advances NPC movement/idles and gently avoids the player. */
  update(dt: number, playerPos: Vec2): void {
    const safeDt = Math.min(dt, 0.1);
    for (const actor of this.actors) {
      if (actor.spec.behavior === 'stroll' && actor.spec.points.length > 1) {
        this.updateStroller(actor, safeDt, playerPos);
      } else {
        this.updateStationary(actor, safeDt, playerPos);
      }
    }
  }

  private updateStroller(actor: NpcActor, dt: number, playerPos: Vec2): void {
    if (actor.pauseTimer > 0) {
      actor.pauseTimer -= dt;
      actor.rig.place(actor.pos, dt);
      return;
    }

    const goal = actor.spec.points[actor.targetIdx];
    const dx = goal.x - actor.pos.x;
    const dz = goal.z - actor.pos.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 0.35) {
      actor.targetIdx = (actor.targetIdx + 1) % actor.spec.points.length;
      actor.pauseTimer = 1.0 + Math.random() * 1.4;
      actor.rig.place(actor.pos, dt);
      return;
    }

    let vx = (dx / dist) * STROLL_SPEED;
    let vz = (dz / dist) * STROLL_SPEED;

    // Gentle avoidance around the player so strollers don't walk through them.
    const pdx = actor.pos.x - playerPos.x;
    const pdz = actor.pos.z - playerPos.z;
    const pDist = Math.hypot(pdx, pdz);
    if (pDist > 1e-3 && pDist < PLAYER_AVOID_RADIUS) {
      const push = ((PLAYER_AVOID_RADIUS - pDist) / PLAYER_AVOID_RADIUS) * 2.4;
      vx += (pdx / pDist) * push;
      vz += (pdz / pDist) * push;
    }

    const next = { x: actor.pos.x + vx * dt, z: actor.pos.z + vz * dt };
    const solved = resolveCircle(next, NPC_RADIUS, HUB_COLLIDERS);
    actor.pos = {
      x: clamp(solved.x, -HUB_BOUNDS + 1, HUB_BOUNDS - 1),
      z: clamp(solved.z, -HUB_BOUNDS + 1, HUB_BOUNDS - 1),
    };
    actor.rig.place(actor.pos, dt);
  }

  private updateStationary(actor: NpcActor, dt: number, playerPos: Vec2): void {
    actor.actionTimer -= dt;
    const nearPlayer = distance(actor.pos, playerPos) < 3.2;

    if (actor.spec.behavior === 'play' && actor.actionTimer <= 0) {
      actor.rig.celebrate();
      actor.actionTimer = 3.2 + Math.random() * 2.8;
    } else if (actor.spec.behavior === 'chat' && actor.actionTimer <= 0) {
      actor.actionTimer = 4.5 + Math.random() * 3.0;
    }

    // Glancing toward the player when they walk right up to a chatting/playing neighbor.
    let face = actor.facing;
    if (nearPlayer) {
      face = Math.atan2(playerPos.x - actor.pos.x, playerPos.z - actor.pos.z);
    }
    actor.rig.place(actor.pos, dt, face);
  }

  /** Softly pushes the player away from overlapping an NPC without snagging. */
  separatePlayer(pos: Vec2, playerRadius: number, players: readonly Vec2[]): Vec2 {
    let x = pos.x;
    let z = pos.z;
    const minDist = playerRadius + NPC_RADIUS;
    const separate = (other: Vec2) => {
      const dx = x - other.x;
      const dz = z - other.z;
      const d = Math.hypot(dx, dz);
      if (d > 1e-4 && d < minDist) {
        const push = (minDist - d) * 0.65;
        x += (dx / d) * push;
        z += (dz / d) * push;
      }
    };
    for (const actor of this.actors) separate(actor.pos);
    for (const player of players) separate(player);
    return { x, z };
  }
}
