import * as THREE from 'three';
import type { Vec2 } from '../../core/types';
import { createStage } from '../../core/stage';
import { createAmbientMotes, updateBanderitas, type AmbientMotesHandle } from '../../entities/ambient';
import { CharacterRig, type HairStyle } from '../../entities/character';
import { createLabelSprite } from '../../entities/label-sprite';
import { boxMesh, cylinderMesh, flatMaterial } from '../../entities/props';
import { DustTrail, Particles } from '../../entities/particles';
import { buildAgawanPark } from './scenery';
import {
  canTag, getPlayer, isInOwnBase, TUNING,
  type AgawanState, type Participant, type Team,
} from './sim';

const BLUE_SHIRTS = [0x2f6fde, 0x4688f1, 0x1e56b8, 0x3a7bd5, 0x5b9bf5] as const;
const RED_SHIRTS = [0xd64040, 0xe85d4a, 0xb52b2b, 0xc94c3a, 0xf07060] as const;
const HAIR_STYLES: readonly HairStyle[] = ['spiky', 'parted', 'bob'];

const RING_COLORS = {
  charged: 0xffe047,
  playerNeutral: 0x60a5fa,
  playerDanger: 0xf59e0b,
  enemyTargetable: 0x34d399,
  enemyThreat: 0xff3b3b,
  neutral: 0xf7f4ea,
  teammate: 0x93c5fd,
  prisoner: 0xfff27a,
} as const;

const TEAM_FLAG_COLORS: Record<Team, { cloth: number; trim: number }> = {
  blue: { cloth: 0x2f6fde, trim: 0x93c5fd },
  red: { cloth: 0xd64040, trim: 0xfca5a5 },
};

/** Small hand-held flag on a pole, shown while a team's flag is carried or lying dropped. */
function createPortableFlag(team: Team): { group: THREE.Group; cloth: THREE.Mesh } {
  const { cloth: color, trim } = TEAM_FLAG_COLORS[team];
  const group = new THREE.Group();
  const pole = cylinderMesh(0.035, 0.035, 1.7, 0x7d5330, 6);
  pole.position.y = 0.85;
  const cloth = boxMesh(0.62, 0.36, 0.04, color);
  cloth.position.set(0.33, 1.48, 0);
  const stripe = boxMesh(0.58, 0.07, 0.05, trim);
  stripe.position.y = -0.09;
  cloth.add(stripe);
  group.add(pole, cloth);
  group.visible = false;
  return { group, cloth };
}

interface ParticipantVisual {
  rig: CharacterRig;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  beacon: THREE.Mesh;
  beaconMat: THREE.MeshStandardMaterial;
}

export class AgawanBaseView {
  readonly scene: THREE.Scene;
  /** Tall neighborhood props that can occlude characters in isometric view. */
  readonly props: THREE.Object3D[] = [];
  private readonly visuals = new Map<string, ParticipantVisual>();
  private readonly banderitas: THREE.Group[];
  private readonly motes: AmbientMotesHandle;
  private readonly blueBaseDisc: THREE.Mesh;
  private readonly redBaseDisc: THREE.Mesh;
  private readonly blueFlag: THREE.Mesh;
  private readonly redFlag: THREE.Mesh;
  private readonly portableFlags: Record<Team, { group: THREE.Group; cloth: THREE.Mesh }>;
  private readonly particles = new Particles();
  private readonly dust = new DustTrail(this.particles);

  constructor(state: AgawanState) {
    const arena = state.arena;
    this.scene = createStage({
      size: Math.max(16, arena.halfLength + 3),
      groundColor: 0x80a65a,
      mood: 'afternoon',
      groundTexture: 'grass',
      groundRepeat: 36,
      fog: true,
    });

    const park = buildAgawanPark(this.scene, arena);
    this.props.push(...park.props);
    this.banderitas = park.banderitas;
    this.blueBaseDisc = park.blueBaseDisc;
    this.redBaseDisc = park.redBaseDisc;
    this.blueFlag = park.blueFlag;
    this.redFlag = park.redFlag;
    this.portableFlags = { blue: createPortableFlag('blue'), red: createPortableFlag('red') };
    this.scene.add(this.portableFlags.blue.group, this.portableFlags.red.group);

    // Clear isometric labels for bases and prisons.
    const blueLabel = createLabelSprite('Blue Base', { background: '#dbeafe', color: '#1e3a8a', height: 0.68 });
    blueLabel.position.set(arena.blueBase.x, 3.25, arena.blueBase.z - 0.9);
    const redLabel = createLabelSprite('Red Base', { background: '#fee2e2', color: '#7f1d1d', height: 0.68 });
    redLabel.position.set(arena.redBase.x, 3.25, arena.redBase.z + 0.9);
    const bluePrisonLabel = createLabelSprite('Prison', { background: '#fef3c7', color: '#78350f', height: 0.52 });
    bluePrisonLabel.position.set(arena.bluePrison.x, 1.5, arena.bluePrison.z);
    const redPrisonLabel = createLabelSprite('Prison', { background: '#fef3c7', color: '#78350f', height: 0.52 });
    redPrisonLabel.position.set(arena.redPrison.x, 1.5, arena.redPrison.z);
    this.scene.add(blueLabel, redLabel, bluePrisonLabel, redPrisonLabel);

    // Subtle sunlit afternoon dust motes drifting across the park.
    this.motes = createAmbientMotes(Math.max(arena.halfWidth, arena.halfLength) + 4, 'dust', 34);
    this.scene.add(this.motes.group);

    // Build character rigs + ground status rings + prisoner beacons.
    for (const p of state.participants) {
      const rig = new CharacterRig({
        shirt: p.team === 'blue' ? BLUE_SHIRTS[p.slot % BLUE_SHIRTS.length] : RED_SHIRTS[p.slot % RED_SHIRTS.length],
        shorts: p.team === 'blue' ? 0x1e293b : 0x3b2f2f,
        accessory: p.isPlayer ? 'cap' : p.team === 'red' && p.slot === 0 ? 'headband' : undefined,
        accent: p.team === 'blue' ? 0xffe047 : 0xff8c1a,
        hairStyle: HAIR_STYLES[p.slot % HAIR_STYLES.length],
      });

      const ringMat = new THREE.MeshBasicMaterial({
        color: RING_COLORS.neutral,
        transparent: true,
        opacity: 0.8,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.64, 28), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;

      const beaconMat = flatMaterial(RING_COLORS.prisoner, { emissive: 0xffc83d, emissiveIntensity: 0.45 });
      const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), beaconMat);
      beacon.visible = false;

      this.scene.add(rig.group, ring, beacon);
      this.visuals.set(p.id, { rig, ring, ringMat, beacon, beaconMat });
    }

    this.scene.add(this.particles.object);
  }

  onTagged(actorId: string, targetId: string, at: Vec2, team: Team): void {
    this.visuals.get(actorId)?.rig.lunge();
    this.visuals.get(targetId)?.rig.recoil();
    const color = team === 'blue' ? 0x60a5fa : 0xff6b6b;
    this.particles.burst(at, { count: 16, color, speed: 3.2, up: 3.0, life: 0.55, y: 0.7 });
    this.particles.burst(at, { count: 8, color: 0xfff8e8, speed: 2.2, up: 2.0, life: 0.4, y: 0.5 });
  }

  onRescued(actorId: string, targetId: string, at: Vec2): void {
    this.visuals.get(actorId)?.rig.celebrate();
    this.visuals.get(targetId)?.rig.squash();
    this.particles.burst(at, { count: 14, color: 0x34d399, speed: 2.8, up: 4.0, life: 0.7, size: 0.13, y: 0.7 });
    this.particles.burst(at, { count: 10, color: 0xffe047, speed: 2.2, up: 3.5, life: 0.6, size: 0.11, y: 0.9 });
  }

  onCaptured(actorId: string, at: Vec2, team: Team): void {
    this.visuals.get(actorId)?.rig.celebrate();
    const palette = team === 'blue'
      ? [0x3b82f6, 0xffe047, 0x60a5fa, 0x34d399]
      : [0xe63946, 0xffb703, 0xfb8500, 0xfff8e8];
    for (const color of palette) {
      this.particles.burst(at, { count: 9, color, speed: 3.0, up: 6.2, life: 1.1, size: 0.14, y: 1.0 });
    }
  }

  onRecharged(at: Vec2, team: Team): void {
    const color = team === 'blue' ? 0x60a5fa : 0xff6b6b;
    this.particles.burst(at, { count: 10, color, speed: 2.2, up: 2.4, life: 0.45, size: 0.1, y: 0.3 });
    this.particles.burst(at, { count: 6, color: 0xffe047, speed: 1.6, up: 2.8, life: 0.4, size: 0.09, y: 0.4 });
  }

  onFlagTaken(actorId: string, at: Vec2, team: Team): void {
    this.visuals.get(actorId)?.rig.celebrate();
    const color = team === 'blue' ? 0x60a5fa : 0xff6b6b;
    this.particles.burst(at, { count: 14, color, speed: 2.6, up: 4.5, life: 0.7, size: 0.12, y: 1.0 });
    this.particles.burst(at, { count: 8, color: 0xffe047, speed: 2.0, up: 4.0, life: 0.6, size: 0.1, y: 1.2 });
  }

  onFlagDropped(at: Vec2): void {
    this.particles.burst(at, { count: 12, color: 0xe8dcc0, speed: 2.4, up: 1.8, life: 0.5, y: 0.3 });
  }

  onFlagReturned(at: Vec2, team: Team): void {
    const color = team === 'blue' ? 0x60a5fa : 0xff6b6b;
    this.particles.burst(at, { count: 12, color, speed: 2.2, up: 3.2, life: 0.55, size: 0.11, y: 0.4 });
  }

  onDodged(p: Participant): void {
    this.visuals.get(p.id)?.rig.roll(p.dodgeDir, TUNING.dodgeTime + 0.08);
    this.particles.burst(p.pos, { count: 9, color: 0xe8dcc0, speed: 2.2, up: 1.3, life: 0.4 });
  }

  sync(s: AgawanState, dt: number, time: number): void {
    const player = getPlayer(s);
    const activeReds = s.participants.filter((p) => p.team === 'red' && p.status === 'active');
    const playerCanTagAny = player.status === 'active' && activeReds.some((r) => canTag(s.arena, player, r));
    const anyRedCanTagPlayer = player.status === 'active' && activeReds.some((r) => canTag(s.arena, r, player));

    for (const p of s.participants) {
      const v = this.visuals.get(p.id);
      if (!v) continue;

      v.rig.setSprinting(p.sprinting);
      v.rig.setCrouch(p.status === 'prisoner', dt);
      v.rig.place(p.pos, dt);
      // Blink slightly during grace period so immunity is readable.
      v.rig.group.visible = p.grace === 0 || Math.floor(time * 12) % 2 === 0;

      v.ring.position.set(p.pos.x, 0.03, p.pos.z);

      if (p.status === 'prisoner') {
        v.ringMat.color.setHex(RING_COLORS.prisoner);
        v.ringMat.opacity = 0.6 + Math.sin(time * 7) * 0.3;
        v.ring.scale.setScalar(1.05 + Math.sin(time * 6) * 0.12);
        v.beacon.visible = true;
        v.beacon.position.set(p.pos.x, 1.85 + Math.sin(time * 5) * 0.14, p.pos.z);
        v.beacon.rotation.y = time * 2.4;
      } else {
        v.beacon.visible = false;
        if (p.isPlayer) {
          if (playerCanTagAny || isInOwnBase(s.arena, p)) {
            v.ringMat.color.setHex(RING_COLORS.charged);
            v.ringMat.opacity = 0.92;
            v.ring.scale.setScalar(1.08 + Math.sin(time * 7) * 0.08);
          } else if (anyRedCanTagPlayer) {
            v.ringMat.color.setHex(RING_COLORS.playerDanger);
            v.ringMat.opacity = 0.78;
            v.ring.scale.setScalar(1.0 + Math.sin(time * 5) * 0.06);
          } else {
            v.ringMat.color.setHex(RING_COLORS.playerNeutral);
            v.ringMat.opacity = 0.75;
            v.ring.scale.setScalar(1.0);
          }
        } else if (p.team === 'red') {
          if (player.status === 'active' && canTag(s.arena, player, p)) {
            v.ringMat.color.setHex(RING_COLORS.enemyTargetable);
            v.ringMat.opacity = 0.85;
            v.ring.scale.setScalar(1.0 + Math.sin(time * 6) * 0.07);
          } else if (player.status === 'active' && canTag(s.arena, p, player)) {
            v.ringMat.color.setHex(RING_COLORS.enemyThreat);
            v.ringMat.opacity = 0.9;
            v.ring.scale.setScalar(1.08 + Math.sin(time * 8) * 0.1);
          } else {
            v.ringMat.color.setHex(RING_COLORS.neutral);
            v.ringMat.opacity = 0.3;
            v.ring.scale.setScalar(0.92);
          }
        } else {
          // Blue AI teammate
          const charged = activeReds.some((r) => canTag(s.arena, p, r));
          v.ringMat.color.setHex(charged ? RING_COLORS.charged : RING_COLORS.teammate);
          v.ringMat.opacity = charged ? 0.55 : 0.3;
          v.ring.scale.setScalar(0.95);
        }
      }
    }

    this.syncFlags(s, time);

    // Gentle wave on base flags, fiesta banderitas, subtle base disc pulse, and drifting afternoon motes.
    this.blueFlag.rotation.y = Math.sin(time * 3.5) * 0.22;
    this.redFlag.rotation.y = Math.sin(time * 3.5 + 1.2) * 0.22;
    for (const b of this.banderitas) updateBanderitas(b, time);
    this.motes.update(dt);

    const pulse = 0.32 + Math.sin(time * 3.5) * 0.08;
    (this.blueBaseDisc.material as THREE.MeshStandardMaterial).opacity = pulse;
    (this.redBaseDisc.material as THREE.MeshStandardMaterial).opacity = pulse;

    if (player.status === 'active') this.dust.update(player.pos, dt);
    this.particles.update(dt);
  }

  /** Base cloth shows only while the flag is home; otherwise the portable flag rides its carrier or lies on the ground. */
  private syncFlags(s: AgawanState, time: number): void {
    for (const team of ['blue', 'red'] as const) {
      const flag = s.flags[team];
      (team === 'blue' ? this.blueFlag : this.redFlag).visible = flag.atBase;
      const portable = this.portableFlags[team];
      portable.group.visible = !flag.atBase;
      if (flag.atBase) continue;

      const carrier = flag.holder === null ? null : s.participants.find((p) => p.id === flag.holder);
      if (carrier) {
        // Trail slightly behind the carrier's movement, upright and fluttering.
        const speed = Math.hypot(carrier.vel.x, carrier.vel.z);
        const back = speed > 0.1 ? { x: -carrier.vel.x / speed, z: -carrier.vel.z / speed } : { x: 0, z: 0 };
        portable.group.position.set(carrier.pos.x + back.x * 0.28, 0.45, carrier.pos.z + back.z * 0.28);
        portable.group.rotation.set(0, Math.atan2(back.x, back.z) + Math.PI / 2, 0);
        portable.cloth.rotation.y = Math.sin(time * 9) * 0.3;
      } else {
        // Lying on the ground where its carrier was tagged.
        portable.group.position.set(flag.pos.x, 0.06, flag.pos.z);
        portable.group.rotation.set(0, 0.6, Math.PI / 2 - 0.12);
        portable.cloth.rotation.y = 0;
      }
    }
  }
}
