import * as THREE from 'three';
import type { Vec2 } from '../../core/types';
import { createStage } from '../../core/stage';
import { distance } from '../../core/vec2';
import { CharacterRig } from '../../entities/character';
import { createLabelSprite } from '../../entities/label-sprite';
import {
  boxMesh, createChalkLine, createChalkRing, cylinderMesh,
} from '../../entities/props';
import { CAN_HOME, FIELD, inSweetSpot, PLAYER_ID, throwRange, TUNING, type TumbangState } from './sim';
import { DustTrail, Particles } from '../../entities/particles';
import { buildTumbangScenery, type TumbangScenery } from './scenery';

const PLAYER_SHIRT = 0x2f6fde;
const AI_SHIRTS = [0x3aa655, 0xe8b923, 0x9b5de5];

export function createCan(): THREE.Group {
  const g = new THREE.Group();
  const body = cylinderMesh(0.18, 0.18, 0.42, 0xb8c0c8, 14);
  (body.material as THREE.MeshStandardMaterial).metalness = 0.6;
  const band = cylinderMesh(0.185, 0.185, 0.18, 0xd64040, 14);
  g.add(body, band);
  return g;
}

export class TumbangView {
  readonly scene: THREE.Scene;
  /** The store, house and trees: tall enough to hide a character. */
  readonly props: THREE.Object3D[] = [];
  private readonly rigs = new Map<string, CharacterRig>();
  private readonly slippers = new Map<string, THREE.Mesh>();
  private readonly heldSlippers = new Map<string, THREE.Mesh>();
  private readonly taya: CharacterRig;
  private readonly can = createCan();
  private readonly carryPos = new THREE.Vector3();
  private wasCarrying = false;
  private readonly aimLine: THREE.Mesh;
  private readonly aimRing: THREE.Mesh;
  private canRoll = 0;
  /** Height and vertical speed of the can's bounce after a knock. */
  private canHop = 0;
  private canHopV = 0;
  /** Squash on landing or being set upright, 0..1. */
  private canSquash = 0;
  private readonly particles = new Particles();
  private readonly playerDust = new DustTrail(this.particles);
  private readonly tayaDust = new DustTrail(this.particles);
  private readonly slipperStates = new Map<string, string>();
  private readonly scenery: TumbangScenery;
  private elapsed = 0;

  constructor(state: TumbangState) {
    this.scene = createStage({
      size: 15,
      groundColor: 0xb7a78e,
      mood: 'golden-hour',
      groundTexture: 'concrete',
      groundRepeat: 24,
      fog: true,
    });
    this.taya = new CharacterRig({
      shirt: state.playerRole === 'taya' ? PLAYER_SHIRT : 0xd64040,
      shorts: 0x3a3a3a,
      accessory: state.playerRole === 'taya' ? 'cap' : 'headband',
      hairStyle: state.playerRole === 'taya' ? 'spiky' : 'parted',
    });
    const hw = FIELD.halfWidth;
    this.scene.add(
      createChalkLine({ x: -hw, z: FIELD.throwLineZ }, { x: hw, z: FIELD.throwLineZ }, 0.16),
      createChalkRing(CAN_HOME, FIELD.circleRadius),
    );
    const lineLabel = createLabelSprite('Throw line', { height: 0.6 });
    lineLabel.position.set(-hw + 1.6, 0.9, FIELD.throwLineZ + 0.4);
    this.scene.add(lineLabel);

    this.scenery = buildTumbangScenery(this.scene);
    this.props.push(...this.scenery.occluders);

    const aiHair = ['bob', 'parted', 'spiky'] as const;
    let aiIndex = 0;
    state.throwers.forEach((t) => {
      const isPlayer = t.id === PLAYER_ID;
      const idx = isPlayer ? 0 : aiIndex++;
      const shirt = isPlayer ? PLAYER_SHIRT : AI_SHIRTS[idx % AI_SHIRTS.length];
      const rig = new CharacterRig({
        shirt,
        accessory: isPlayer ? 'cap' : undefined,
        hairStyle: isPlayer ? 'spiky' : aiHair[idx % aiHair.length],
      });
      this.rigs.set(t.id, rig);
      const slipper = boxMesh(0.22, 0.05, 0.5, shirt);
      this.slippers.set(t.id, slipper);
      const held = boxMesh(0.18, 0.045, 0.42, shirt);
      held.position.set(0, -0.02, 0.08);
      rig.rightHandSlot.add(held);
      this.heldSlippers.set(t.id, held);
      this.scene.add(rig.group, slipper);
    });
    this.scene.add(this.taya.group, this.can, this.particles.object);

    this.aimLine = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.02, 1),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 }),
    );
    this.aimRing = new THREE.Mesh(
      new THREE.RingGeometry(0.3, 0.42, 24),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, side: THREE.DoubleSide }),
    );
    this.aimRing.rotation.x = -Math.PI / 2;
    this.scene.add(this.aimLine, this.aimRing);
  }

  onKnocked(s: TumbangState): void {
    this.canHopV = 4.5;
    this.particles.burst(s.can.pos, { count: 12, color: 0xdde3e8, speed: 2.5, up: 3, life: 0.5, y: 0.3 });
  }

  onCanReset(): void {
    this.canHop = 0;
    this.canHopV = 0;
    this.canSquash = 1;
    this.taya.pickup();
    this.particles.burst(CAN_HOME, { count: 10, color: 0xd9c49a, speed: 1.8, up: 1.5, life: 0.5 });
  }

  onThrown(id: string, sweet: boolean): void {
    this.rigs.get(id)?.throwSlipper(sweet);
  }

  onPickedUp(id: string): void {
    this.rigs.get(id)?.pickup();
  }

  onSafe(id: string): void {
    this.rigs.get(id)?.celebrate();
  }

  onRolled(id: string, s: TumbangState): void {
    const rig = this.rigs.get(id);
    const thrower = s.throwers.find((t) => t.id === id);
    if (!rig || !thrower) return;
    rig.roll(thrower.rollDir, TUNING.rollTime);
    const p = rig.group.position;
    this.particles.burst({ x: p.x, z: p.z }, { count: 10, color: 0xe8dcc0, speed: 2.2, up: 1.2, life: 0.4 });
  }

  onTagged(id: string): void {
    const rig = this.rigs.get(id);
    this.taya.lunge();
    if (!rig) return;
    rig.recoil();
    const p = rig.group.position;
    this.particles.burst({ x: p.x, z: p.z }, { count: 14, color: 0xf7f4ea, speed: 3, up: 3, life: 0.6, y: 0.6 });
  }

  sync(s: TumbangState, aim: Vec2 | null, dt: number): void {
    for (const t of s.throwers) {
      const rig = this.rigs.get(t.id);
      const slipper = this.slippers.get(t.id);
      const held = this.heldSlippers.get(t.id);
      if (!rig || !slipper) continue;
      rig.group.visible = !t.out;
      rig.setSprinting(t.sprinting);
      rig.setThrowCharge(t.charge / TUNING.fullCharge, inSweetSpot(t.charge));
      if (held) held.visible = !t.out && t.slipper.state === 'held';
      let face: number | undefined;
      if (t.charge > 0) {
        const target = t.id === PLAYER_ID && aim ? aim : CAN_HOME;
        face = Math.atan2(target.x - t.pos.x, target.z - t.pos.z);
      }
      rig.place(t.pos, dt, face);
      this.placeSlipper(slipper, t.slipper);
      // Chalk-dust puff where a slipper lands.
      if (this.slipperStates.get(t.id) === 'flying' && t.slipper.state === 'ground') {
        this.particles.burst(t.slipper.pos, { count: 8, color: 0xe8dcc0, speed: 1.4, up: 1.4, life: 0.45 });
      }
      this.slipperStates.set(t.id, t.slipper.state);
    }
    const player = s.throwers.find((t) => t.id === PLAYER_ID);
    if (player && !player.out) this.playerDust.update(player.pos, dt);
    if (!this.wasCarrying && s.taya.carrying) this.taya.pickup();
    this.wasCarrying = s.taya.carrying;
    this.taya.setCarrying(s.taya.carrying);
    this.taya.setSprinting(!s.taya.carrying && !s.can.upright);
    this.taya.place(s.taya.pos, dt);
    this.tayaDust.update(s.taya.pos, dt);
    this.particles.update(dt);
    this.elapsed += dt;
    this.scenery.update(dt, this.elapsed);
    this.placeCan(s, dt);
    this.placeAim(s, aim);
  }

  private placeSlipper(mesh: THREE.Mesh, sl: TumbangState['throwers'][number]['slipper']): void {
    mesh.visible = sl.state !== 'held';
    if (sl.state === 'flying') {
      const total = Math.max(0.01, distance(sl.from, sl.target));
      const t = distance(sl.from, sl.pos) / total;
      mesh.position.set(sl.pos.x, 0.4 + 4 * 1.6 * t * (1 - t), sl.pos.z);
      mesh.rotation.y += 0.5;
    } else {
      mesh.position.set(sl.pos.x, 0.03, sl.pos.z);
    }
  }

  private placeCan(s: TumbangState, dt: number): void {
    const { can, taya } = s;
    // Bounce: simple gravity with a lossy floor; squash briefly on each landing.
    if (this.canHopV !== 0 || this.canHop > 0) {
      this.canHopV -= 22 * dt;
      this.canHop += this.canHopV * dt;
      if (this.canHop <= 0) {
        this.canHop = 0;
        this.canSquash = Math.min(1, Math.abs(this.canHopV) / 5);
        this.canHopV = Math.abs(this.canHopV) > 1.2 ? -this.canHopV * 0.45 : 0;
      }
    }
    this.canSquash = Math.max(0, this.canSquash - dt * 5);
    const sq = this.canSquash * 0.35;
    this.can.scale.set(1 + sq, 1 - sq, 1 + sq);
    if (taya.carrying) {
      this.taya.getCarryPosition(this.carryPos);
      this.can.position.copy(this.carryPos);
      this.can.rotation.set(0, this.taya.group.rotation.y, 0);
    } else if (can.upright) {
      this.can.position.set(can.pos.x, 0.21, can.pos.z);
      this.can.rotation.set(0, 0, 0);
    } else {
      this.canRoll += Math.hypot(can.vel.x, can.vel.z) * dt * 5;
      this.can.position.set(can.pos.x, 0.18 + this.canHop, can.pos.z);
      this.can.rotation.set(this.canRoll, Math.atan2(can.vel.x, can.vel.z), Math.PI / 2, 'YXZ');
    }
  }

  private placeAim(s: TumbangState, aim: Vec2 | null): void {
    const player = s.throwers.find((t) => t.id === PLAYER_ID);
    const show = !!player && !!aim && player.slipper.state === 'held' && player.pos.z >= FIELD.throwLineZ;
    this.aimLine.visible = show;
    this.aimRing.visible = show;
    if (!show || !player || !aim) return;
    const dx = aim.x - player.pos.x;
    const dz = aim.z - player.pos.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-3) return;
    const range = throwRange(player.charge);
    const dir = { x: dx / len, z: dz / len };
    this.aimLine.scale.z = range;
    this.aimLine.rotation.y = Math.atan2(dir.x, dir.z);
    this.aimLine.position.set(player.pos.x + (dir.x * range) / 2, 0.05, player.pos.z + (dir.z * range) / 2);
    this.aimRing.position.set(player.pos.x + dir.x * range, 0.06, player.pos.z + dir.z * range);
    // White idle, yellow charging, green in the sweet spot: release on green.
    let color = 0xffffff;
    if (inSweetSpot(player.charge)) color = 0x3ddc5a;
    else if (player.charge > 0) color = 0xffd23f;
    (this.aimLine.material as THREE.MeshBasicMaterial).color.set(color);
    (this.aimRing.material as THREE.MeshBasicMaterial).color.set(color);
  }
}
