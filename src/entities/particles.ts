import * as THREE from 'three';
import type { Vec2 } from '../core/types';
import { distance } from '../core/vec2';

export interface BurstOptions {
  count: number;
  color: number;
  /** Horizontal spread speed. */
  speed?: number;
  /** Upward launch speed. */
  up?: number;
  life?: number;
  size?: number;
  /** Spawn height. */
  y?: number;
  gravity?: number;
}

interface Particle {
  alive: boolean;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number; maxLife: number;
  size: number; gravity: number;
}

const MAX = 240;
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

/** Pooled cube particles (dust, chalk, confetti) drawn in one instanced mesh. */
export class Particles {
  readonly object: THREE.InstancedMesh;
  private readonly pool: Particle[] = [];
  private next = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();
  private readonly p = new THREE.Vector3();
  private readonly c = new THREE.Color();

  constructor() {
    this.object = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }),
      MAX,
    );
    this.object.frustumCulled = false;
    for (let i = 0; i < MAX; i++) {
      this.pool.push({ alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, size: 0, gravity: 0 });
      this.object.setMatrixAt(i, HIDDEN);
      this.object.setColorAt(i, this.c.set(0xffffff));
    }
  }

  burst(at: Vec2, o: BurstOptions): void {
    const { speed = 1.5, up = 2, life = 0.6, size = 0.12, y = 0.1, gravity = 9 } = o;
    for (let n = 0; n < o.count; n++) {
      const i = this.next;
      this.next = (this.next + 1) % MAX;
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.4 + Math.random() * 0.6);
      Object.assign(this.pool[i], {
        alive: true,
        x: at.x, y, z: at.z,
        vx: Math.cos(a) * sp, vy: up * (0.5 + Math.random() * 0.5), vz: Math.sin(a) * sp,
        life: life * (0.7 + Math.random() * 0.3), maxLife: life,
        size: size * (0.7 + Math.random() * 0.6), gravity,
      });
      this.object.setColorAt(i, this.c.set(o.color));
    }
    if (this.object.instanceColor) this.object.instanceColor.needsUpdate = true;
  }

  update(dt: number): void {
    for (let i = 0; i < MAX; i++) {
      const pt = this.pool[i];
      if (!pt.alive) continue;
      pt.life -= dt;
      if (pt.life <= 0) {
        pt.alive = false;
        this.object.setMatrixAt(i, HIDDEN);
        continue;
      }
      pt.vy -= pt.gravity * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.z += pt.vz * dt;
      if (pt.y < 0.02) {
        pt.y = 0.02;
        pt.vy = 0;
        pt.vx *= 0.8;
        pt.vz *= 0.8;
      }
      const k = pt.size * Math.min(1, (pt.life / pt.maxLife) * 2);
      this.m.compose(this.p.set(pt.x, pt.y, pt.z), this.q, this.s.set(k, k, k));
      this.object.setMatrixAt(i, this.m);
    }
    this.object.instanceMatrix.needsUpdate = true;
  }
}

/** Kicks up small dust puffs behind a character while it runs. */
export class DustTrail {
  private last: Vec2 | null = null;
  private timer = 0;

  constructor(
    private readonly particles: Particles,
    private readonly color = 0xd9c49a,
  ) {}

  update(pos: Vec2, dt: number): void {
    const moved = this.last ? distance(pos, this.last) : 0;
    this.last = { x: pos.x, z: pos.z };
    if (dt <= 0 || moved > 1.5) return;
    const speed = moved / dt;
    this.timer -= dt;
    if (speed > 3 && this.timer <= 0) {
      this.timer = 0.09;
      this.particles.burst(pos, { count: 2, color: this.color, speed: 0.6, up: 1.2, life: 0.45, size: 0.1, gravity: 4 });
    }
  }
}
