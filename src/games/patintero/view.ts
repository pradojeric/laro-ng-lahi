import * as THREE from 'three';
import { createStage } from '../../core/stage';
import { CharacterRig } from '../../entities/character';
import { createLabelSprite } from '../../entities/label-sprite';
import { createChalkLine, flatMaterial } from '../../entities/props';
import { COURT, TUNING, type PatinteroState } from './sim';
import { DustTrail, Particles } from '../../entities/particles';
import { buildPatinteroScenery, type PatinteroScenery } from './scenery';

function zone(z0: number, z1: number, color: number): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(COURT.halfWidth * 2, Math.abs(z1 - z0)),
    flatMaterial(color, { transparent: true, opacity: 0.45 }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.set(0, 0.006, (z0 + z1) / 2);
  return m;
}

const PLAYER_SHIRT = 0x2f6fde;

export class PatinteroView {
  readonly scene: THREE.Scene;
  /** Trees and houses tall enough to hide a character. */
  readonly props: THREE.Object3D[] = [];
  private readonly runner: CharacterRig;
  /** Ring under the guard the player controls, when playing guard. */
  private readonly marker: THREE.Mesh;
  private readonly guards = new Map<string, CharacterRig>();
  private readonly homeZone: THREE.Mesh;
  private readonly farZone: THREE.Mesh;
  private readonly particles = new Particles();
  private readonly dust = new DustTrail(this.particles);
  private readonly scenery: PatinteroScenery;

  constructor(state: PatinteroState) {
    this.scene = createStage({
      size: 15,
      groundColor: 0x5c6066,
      mood: 'bright-midday',
      groundTexture: 'asphalt',
      groundRepeat: 26,
      fog: true,
    });
    const asGuard = state.playerRole === 'guard';
    this.runner = new CharacterRig({
      shirt: asGuard ? 0x3aa655 : PLAYER_SHIRT,
      accessory: asGuard ? undefined : 'cap',
      hairStyle: asGuard ? 'parted' : 'spiky',
    });
    this.marker = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.6, 28),
      new THREE.MeshBasicMaterial({ color: 0xfff27a, transparent: true, opacity: 0.9, side: THREE.DoubleSide }),
    );
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.visible = false;
    this.scene.add(this.marker);
    const hw = COURT.halfWidth;
    const { startZ, endZ, zoneDepth } = COURT;

    this.homeZone = zone(startZ - zoneDepth, startZ, 0x5cc77a);
    this.farZone = zone(endZ, endZ + zoneDepth, 0xffb347);
    this.scene.add(this.homeZone, this.farZone);

    const lines = [
      createChalkLine({ x: -hw, z: startZ }, { x: -hw, z: endZ }),
      createChalkLine({ x: hw, z: startZ }, { x: hw, z: endZ }),
      createChalkLine({ x: 0, z: startZ }, { x: 0, z: endZ }),
      createChalkLine({ x: -hw, z: startZ }, { x: hw, z: startZ }),
      createChalkLine({ x: -hw, z: endZ }, { x: hw, z: endZ }),
      ...COURT.guardLines.map((z) => createChalkLine({ x: -hw, z }, { x: hw, z })),
    ];
    this.scene.add(...lines);

    const home = createLabelSprite('Home', { background: '#c8f2d2', height: 0.7 });
    home.position.set(0, 1.4, startZ - zoneDepth / 2);
    const far = createLabelSprite('Far end', { background: '#ffe0b0', height: 0.7 });
    far.position.set(0, 1.4, endZ + zoneDepth / 2);
    this.scene.add(home, far);

    this.scenery = buildPatinteroScenery(this.scene);
    this.props.push(...this.scenery.occluders);

    this.scene.add(this.runner.group, this.particles.object);
    const guardHair = ['parted', 'bob', 'spiky'] as const;
    state.guards.forEach((g, i) => {
      const rig = new CharacterRig({
        shirt: g.kind === 'center' ? 0xff8c1a : asGuard ? PLAYER_SHIRT : 0xd64040,
        shorts: 0x3a3a3a,
        accessory: asGuard && g.kind !== 'center' ? 'cap' : g.kind === 'center' ? 'headband' : undefined,
        accent: g.kind === 'center' ? 0xff8c1a : 0xe84a3c,
        hairStyle: guardHair[i % guardHair.length],
      });
      rig.setGuardStance(true);
      this.guards.set(g.id, rig);
      this.scene.add(rig.group);
    });
  }

  /** Called right after a tag; the runner hasn't been redrawn at home yet. */
  onTagged(): void {
    const p = this.runner.group.position;
    this.runner.recoil();
    let closest: CharacterRig | null = null;
    let bestDist = Infinity;
    for (const rig of this.guards.values()) {
      const d = rig.group.position.distanceTo(p);
      if (d < bestDist) {
        bestDist = d;
        closest = rig;
      }
    }
    closest?.lunge();
    this.particles.burst({ x: p.x, z: p.z }, { count: 16, color: 0xf7f4ea, speed: 3, up: 3, life: 0.6, y: 0.6 });
  }

  onDodged(s: PatinteroState): void {
    this.runner.dodgeSlide(s.dodgeDir, TUNING.dodgeTime + 0.06);
    this.particles.burst(s.runner, { count: 10, color: 0xe8dcc0, speed: 2.2, up: 1.2, life: 0.4 });
  }

  onScored(s: PatinteroState): void {
    for (const color of [0xffd23f, 0x3d8bff, 0xe04f4f, 0x5cc77a]) {
      this.particles.burst(s.runner, { count: 8, color, speed: 2.5, up: 6, life: 1.1, size: 0.13, y: 1 });
    }
    this.runner.celebrate();
  }

  /** controlledId: the guard the player drives, if playing guard. */
  sync(s: PatinteroState, dt: number, time: number, controlledId: string | null = null): void {
    this.runner.setSprinting(s.sprinting);
    this.runner.place(s.runner, dt);
    this.dust.update(s.runner, dt);
    this.particles.update(dt);
    this.scenery.update(time);
    this.runner.group.visible = s.invulnerable === 0 || Math.floor(time * 12) % 2 === 0;
    for (const g of s.guards) {
      // Guards stand on their line facing the runner's side of the court.
      this.guards.get(g.id)?.place(g.pos, dt, Math.atan2(s.runner.x - g.pos.x, s.runner.z - g.pos.z));
      if (g.id === controlledId) this.marker.position.set(g.pos.x, 0.04, g.pos.z);
    }
    this.marker.visible = controlledId !== null;
    this.marker.scale.setScalar(1 + Math.sin(time * 6) * 0.08);
    const pulse = 0.35 + Math.sin(time * 4) * 0.15;
    const target = s.phase === 'going' ? this.farZone : this.homeZone;
    const other = s.phase === 'going' ? this.homeZone : this.farZone;
    (target.material as THREE.MeshStandardMaterial).opacity = pulse + 0.2;
    (other.material as THREE.MeshStandardMaterial).opacity = 0.25;
  }
}
