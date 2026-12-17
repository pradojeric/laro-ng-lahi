import * as THREE from 'three';
import { createStage } from '../../core/stage';
import { add, fromAngle, scale } from '../../core/vec2';
import { CharacterRig } from '../../entities/character';
import { segmentAabbHit } from '../../entities/collision';
import { createLabelSprite } from '../../entities/label-sprite';
import {
  createChalkRing, createCrates, createDrum, createHedge, createHouse, createJeepney, createSariSariStore, createTree,
  createWall, cylinderMesh, flatMaterial,
} from '../../entities/props';
import { BASE, MAP_HALF, OBSTACLE_BOXES, OBSTACLES, type ObstacleKind } from './map';
import { addTaguanScenery, type TaguanSceneryHandle } from './scenery';
import { audibleNoise, HIDER_IDS, seekerTuning, type TaguanState } from './sim';
import { DustTrail, Particles } from '../../entities/particles';
import { CONE_SLICES } from '../../entities/occlusion-cutout';

/** Cone slices; matches the cutout's so its reaches can be handed over as they are. */
const CONE_SEGMENTS = CONE_SLICES;

const HOUSE_STYLES: readonly { wall: number; roof: number; stories: 1 | 2; awningColor: number }[] = [
  { wall: 0xe6c89a, roof: 0xa94a36, stories: 2, awningColor: 0x2e6f73 },
  { wall: 0xcbd8c4, roof: 0x3d5d7a, stories: 1, awningColor: 0xd96b43 },
];

function buildObstacle(kind: ObstacleKind, w: number, d: number, houseIndex: number): THREE.Object3D {
  switch (kind) {
    case 'store':
      return createSariSariStore(w, d, { lit: true, awningColor: 0xd94848 });
    case 'jeepney':
      return createJeepney(w, d, { body: 0xe6eaee, roof: 0x1f5aa6, primary: 0xe63946, accent: 0xffbe0b });
    case 'wall':
      return createWall(w, d);
    case 'house': {
      const style = HOUSE_STYLES[houseIndex % HOUSE_STYLES.length];
      return createHouse(w, d, style.wall, style.roof, {
        litWindows: true,
        stories: style.stories,
        awningColor: style.awningColor,
      });
    }
    case 'crates':
      return createCrates(w, d);
    case 'drum':
      return createDrum(w, d);
    case 'hedge':
      return createHedge(w, d);
    case 'tree':
      return createTree(1.3);
  }
}

export class TaguanView {
  readonly scene: THREE.Scene;
  /** Every obstacle: houses, trees, the store and the rest can hide a character. */
  readonly props: THREE.Object3D[] = [];
  /** How far the seeker's cone reaches at each slice, after obstacles cut it short. */
  readonly coneReach = new Float32Array(CONE_SEGMENTS + 1);
  private readonly hiders: CharacterRig[];
  private readonly seeker: CharacterRig;
  private readonly cone: THREE.Mesh;
  private readonly conePositions: Float32Array;
  private readonly particles = new Particles();
  private readonly hiderDust = HIDER_IDS.map(() => new DustTrail(this.particles));
  private readonly seekerDust = new DustTrail(this.particles);
  private readonly scenery: TaguanSceneryHandle;
  /** "!" over the seeker's head once the hider is spotted. */
  private readonly alert = createLabelSprite('!', { background: '#e04f4f', color: '#fff8e8', height: 0.7 });

  constructor(asSeeker = false) {
    this.scene = createStage({
      size: MAP_HALF,
      groundColor: 0x6c7184,
      mood: 'dusk',
      groundTexture: 'concrete',
      groundRepeat: 32,
      fog: true,
    });
    this.scenery = addTaguanScenery(this.scene);
    this.hiders = HIDER_IDS.map((_, i) => {
      const player = !asSeeker && i === 0;
      const rig = new CharacterRig({
        shirt: player ? 0x2f6fde : [0x3aa655, 0xff9f1c, 0x9b5de5][i],
        accessory: player ? 'cap' : undefined,
        hairStyle: player ? 'spiky' : i === 1 ? 'parted' : 'bob',
      });
      const label = createLabelSprite(player ? 'You' : 'H' + (i + 1), { height: 0.46 });
      label.position.y = 2.05;
      rig.group.add(label);
      rig.group.visible = false;
      return rig;
    });
    this.seeker = new CharacterRig({
      shirt: asSeeker ? 0x2f6fde : 0xd64040,
      shorts: 0x3a3a3a,
      accessory: asSeeker ? 'cap' : 'headband',
      hairStyle: asSeeker ? 'spiky' : 'parted',
    });

    let houseIndex = 0;
    for (const { kind, box } of OBSTACLES) {
      const obj = buildObstacle(kind, box.maxX - box.minX, box.maxZ - box.minZ, kind === 'house' ? houseIndex++ : 0);
      obj.position.set((box.minX + box.maxX) / 2, 0, (box.minZ + box.maxZ) / 2);
      this.scene.add(obj);
      this.props.push(obj);
    }

    const baseCollar = cylinderMesh(0.24, 0.3, 0.24, 0x9b958b, 8);
    baseCollar.position.set(BASE.x, 0.12, BASE.z);
    const post = cylinderMesh(0.15, 0.18, 1.8, 0x7a5230, 8);
    post.position.set(BASE.x, 0.9, BASE.z);
    const lanternCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.22, 8),
      flatMaterial(0xfff1bf, { emissive: 0xffc85c, emissiveIntensity: 1.5, roughness: 0.3 }),
    );
    lanternCap.position.set(BASE.x, 1.9, BASE.z);
    const baseLight = new THREE.PointLight(0xffcf7a, 2.8, 8.5, 1.5);
    baseLight.position.set(BASE.x, 2.15, BASE.z);
    const baseRing = createChalkRing(BASE, 1.35, 0.14);
    const label = createLabelSprite('Base', { background: '#ffd23f', height: 0.6 });
    label.position.set(BASE.x, 2.55, BASE.z);
    this.scene.add(baseCollar, post, lanternCap, baseLight, baseRing, label);

    this.conePositions = new Float32Array((CONE_SEGMENTS + 2) * 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.conePositions, 3));
    const indices: number[] = [];
    for (let i = 1; i <= CONE_SEGMENTS; i++) indices.push(0, i, i + 1);
    geometry.setIndex(indices);
    this.cone = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({ color: 0xfff078, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.cone.frustumCulled = false;

    this.alert.visible = false;
    this.scene.add(...this.hiders.map(h => h.group), this.seeker.group, this.cone, this.particles.object, this.alert);
  }

  private noiseCooldown = 0;

  /** A ring of dust showing the sound a sprint makes; throttled so it reads as footfalls. */
  private onNoise(pos: { x: number; z: number }): void {
    if (this.noiseCooldown > 0) return;
    this.noiseCooldown = 0.28;
    this.particles.burst(pos, { count: 14, color: 0xfff8e8, speed: 4, up: 0.6, life: 0.45, size: 0.08, y: 0.15 });
  }

  /** Called when the seeker first spots the hider. */
  onSpotted(index: number): void {
    this.seeker.startle();
    this.hiders[index].startle();
  }

  /** Called when the seeker catches the hider. */
  onCaught(index: number): void {
    this.seeker.lunge();
    this.hiders[index].recoil();
  }

  /** Called right after a round is won, before the hider is redrawn back at base. */
  onRoundWon(asSeeker = false): void {
    const winner = asSeeker ? this.seeker : this.hiders[0];
    const at = winner.group.position;
    for (const color of [0xffd23f, 0x9b5de5, 0x3d8bff]) {
      this.particles.burst({ x: at.x, z: at.z }, { count: 8, color, speed: 2.5, up: 6, life: 1.1, size: 0.13, y: 1 });
    }
    winner.celebrate();
  }

  sync(s: TaguanState, dt: number): void {
    this.noiseCooldown = Math.max(0, this.noiseCooldown - dt);
    const noise = audibleNoise(s);
    if (noise) this.onNoise(noise);
    this.hiders.forEach((rig, i) => {
      const h = s.hiders[i];
      const frozen = !!s.runner && s.runner !== h;
      rig.group.visible = !h.outcome && (s.playerRole === 'hider' || s.runner === h);
      if (!rig.group.visible) return;
      rig.setSprinting(h.sprinting && !frozen);
      rig.place(h.pos, dt);
      rig.setCrouch(h.crouching, dt);
      rig.setGhost(h.hidden);
      if (!frozen) this.hiderDust[i].update(h.pos, dt);
    });
    this.seeker.setCounting(s.phase === 'counting');
    this.seeker.setSprinting(s.phase === 'racing');
    this.seeker.place(s.seeker.pos, dt, s.seeker.facing);
    this.seekerDust.update(s.seeker.pos, dt);
    this.particles.update(dt);
    this.scenery.update(dt);
    this.alert.visible = s.phase === 'racing';
    if (this.alert.visible) {
      this.alert.position.set(s.seeker.pos.x, 2.1 + Math.abs(Math.sin(performance.now() / 120)) * 0.15, s.seeker.pos.z);
    }
    this.cone.visible = s.phase === 'seeking' || s.phase === 'racing';
    if (this.cone.visible) this.updateCone(s);
  }

  /** Fan of rays clipped against obstacles, so the cone shows what the seeker can really see. */
  private updateCone(s: TaguanState): void {
    const { pos, facing } = s.seeker;
    const { visionRange, visionHalfAngle } = seekerTuning(s);
    const p = this.conePositions;
    p[0] = pos.x;
    p[1] = 0.06;
    p[2] = pos.z;
    for (let i = 0; i <= CONE_SEGMENTS; i++) {
      const a = facing - visionHalfAngle + (2 * visionHalfAngle * i) / CONE_SEGMENTS;
      const end = add(pos, scale(fromAngle(a), visionRange));
      let t = 1;
      for (const box of OBSTACLE_BOXES) {
        const hit = segmentAabbHit(pos, end, box);
        if (hit !== null && hit < t) t = hit;
      }
      this.coneReach[i] = visionRange * t;
      const o = (i + 1) * 3;
      p[o] = pos.x + (end.x - pos.x) * t;
      p[o + 1] = 0.06;
      p[o + 2] = pos.z + (end.z - pos.z) * t;
    }
    this.cone.geometry.attributes.position.needsUpdate = true;
    (this.cone.material as THREE.MeshBasicMaterial).color.set(s.phase === 'racing' ? 0xff4d4d : 0xfff078);
  }
}
