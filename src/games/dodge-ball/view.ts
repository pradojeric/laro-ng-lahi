import * as THREE from 'three';
import type { Vec2 } from '../../core/types';
import { createStage } from '../../core/stage';
import { CharacterRig } from '../../entities/character';
import { createLabelSprite } from '../../entities/label-sprite';
import { createChalkLine, flatMaterial } from '../../entities/props';
import { DustTrail, Particles } from '../../entities/particles';
import {
  BALL_RADIUS,
  COURT,
  DODGER_LIVES,
  type DodgeBallState,
  type EvasionKind,
  type ThrowKind,
} from './types';
import { buildDodgeBallScenery, type DodgeBallScenery } from './scenery';

const PLAYER_SHIRT = 0x2f6fde;
const DODGER_SHIRTS = [0x3aa655, 0xe8b923, 0x9b5de5];
const THROWER_SHIRT = 0xd64040;


const THROW_COLORS: Record<ThrowKind, number> = {
  high: 0xe63946, // Crimson-red: High Throw -> Duck!
  low: 0x2ec4b6,  // Teal: Low Throw -> Jump!
  fast: 0xffbe0b, // Gold: Fastball -> Dash!
};

function createLifePips(): { group: THREE.Group; pips: THREE.Mesh[] } {
  const group = new THREE.Group();
  const pips: THREE.Mesh[] = [];
  const geo = new THREE.SphereGeometry(0.1, 10, 8);
  for (let i = 0; i < DODGER_LIVES; i += 1) {
    const mat = flatMaterial(0xe63946, { roughness: 0.45 });
    const pip = new THREE.Mesh(geo, mat);
    pip.position.set((i - 1) * 0.28, 1.85, 0);
    group.add(pip);
    pips.push(pip);
  }
  return { group, pips };
}

function rayLengthToCourt(origin: Vec2, dir: Vec2): number {
  const tx = dir.x > 1e-4
    ? (COURT.halfW - origin.x) / dir.x
    : dir.x < -1e-4
      ? (-COURT.halfW - origin.x) / dir.x
      : Infinity;
  const tz = dir.z > 1e-4
    ? (COURT.southLineZ - origin.z) / dir.z
    : dir.z < -1e-4
      ? (COURT.northLineZ - origin.z) / dir.z
      : Infinity;
  return Math.max(0.5, Math.min(20, Math.min(tx, tz)));
}

function createBallMesh(): THREE.Group {
  const g = new THREE.Group();
  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(BALL_RADIUS, 18, 14),
    new THREE.MeshStandardMaterial({ color: 0xe85d2a, roughness: 0.48, metalness: 0.04 }),
  );
  sphere.castShadow = true;
  const stripe = new THREE.Mesh(
    new THREE.TorusGeometry(BALL_RADIUS * 0.99, 0.032, 8, 22),
    flatMaterial(0xfff4d6, { roughness: 0.6 }),
  );
  stripe.rotation.x = Math.PI / 2;
  g.add(sphere, stripe);
  return g;
}

export class DodgeBallView {
  readonly scene: THREE.Scene;
  readonly props: THREE.Object3D[] = [];
  private readonly rigs = new Map<string, CharacterRig>();
  private readonly lifePips = new Map<string, { group: THREE.Group; pips: THREE.Mesh[] }>();
  private readonly ball = createBallMesh();
  private readonly ballRing: THREE.Mesh;
  private readonly ballRingMat: THREE.MeshBasicMaterial;
  private readonly ballShadow: THREE.Mesh;
  private readonly telegraphLine: THREE.Mesh;
  private readonly telegraphMat: THREE.MeshBasicMaterial;
  private readonly aimReticle: THREE.Mesh;
  private readonly particles = new Particles();
  private readonly playerDust = new DustTrail(this.particles);
  private readonly scenery: DodgeBallScenery;
  private elapsed = 0;
  private readonly marker = new THREE.Mesh(new THREE.RingGeometry(0.66, 0.78, 40),
    new THREE.MeshBasicMaterial({ color: 0xffdf45 }));
  private readonly trail = Array.from({ length: 7 }, (_, i) =>
    new THREE.Mesh(new THREE.SphereGeometry(0.22 - i * 0.025, 10, 6),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55 - i * 0.07, depthWrite: false })));

  constructor(state: DodgeBallState) {
    this.scene = createStage({
      size: 16,
      groundColor: 0xb5a68e,
      mood: 'golden-hour',
      groundTexture: 'concrete',
      groundRepeat: 24,
      fog: true,
    });

    this.marker.rotation.x = -Math.PI / 2;
    this.scene.add(this.marker, ...this.trail);
    for (const side of [-1, 1]) {
      for (const [i, z] of [-6.7, -5.4, -1.6, 1.8].entries()) {
        const fan = new CharacterRig({ shirt: DODGER_SHIRTS[i % 3], shorts: 0x394561,
          hairStyle: i % 2 ? 'bob' : 'parted' });
        fan.place({ x: side * 9.35, z }, 0, -side * Math.PI / 2);
        fan.group.position.y = 0.14;
        this.scene.add(fan.group);
        const stripe = createChalkLine({ x: side * 7.8, z }, { x: side * 8.4, z: z + 0.45 }, 0.12);
        this.scene.add(stripe);
      }
    }

    // Draw classic Batuhang Bola chalk lines: north/south baselines + sidelines + center zone.
    const hw = COURT.halfW;
    this.scene.add(
      createChalkLine({ x: -hw, z: COURT.northLineZ }, { x: hw, z: COURT.northLineZ }, 0.18),
      createChalkLine({ x: -hw, z: COURT.southLineZ }, { x: hw, z: COURT.southLineZ }, 0.18),
      createChalkLine({ x: -hw, z: COURT.northLineZ }, { x: -hw, z: COURT.southLineZ }, 0.14),
      createChalkLine({ x: hw, z: COURT.northLineZ }, { x: hw, z: COURT.southLineZ }, 0.14),
      createChalkLine({ x: -hw, z: 0 }, { x: hw, z: 0 }, 0.09),
    );

    const northLabel = createLabelSprite('Throw Line', { height: 0.52 });
    northLabel.position.set(-hw + 1.8, 0.75, COURT.northLineZ - 0.55);
    const southLabel = createLabelSprite('Throw Line', { height: 0.52 });
    southLabel.position.set(-hw + 1.8, 0.75, COURT.southLineZ + 0.55);
    this.scene.add(northLabel, southLabel);

    this.scenery = buildDodgeBallScenery(this.scene);
    this.props.push(...this.scenery.occluders);

    // Create dodger rigs + floating life pips.
    const hairStyles = ['spiky', 'bob', 'parted'] as const;
    state.dodgers.forEach((d, i) => {
      const rig = new CharacterRig({
        shirt: DODGER_SHIRTS[i % DODGER_SHIRTS.length],
        shorts: d.isPlayer ? 0x2b3a55 : 0x3d3d4a,
        accessory: i === 0 ? 'cap' : undefined,
        accent: i === 0 ? 0xffd23f : undefined,
        hairStyle: hairStyles[i % hairStyles.length],
      });
      rig.place(d.pos, 0);
      this.rigs.set(d.id, rig);
      this.scene.add(rig.group);

      const pips = createLifePips();
      pips.group.position.set(d.pos.x, 0, d.pos.z);
      this.lifePips.set(d.id, pips);
      this.scene.add(pips.group);
    });

    // Create north and south thrower rigs.
    for (const t of state.throwers) {
      const rig = new CharacterRig({
        shirt: t.side === 'south' ? PLAYER_SHIRT : THROWER_SHIRT,
        shorts: 0x2f2f36,
        accessory: t.side === 'south' ? 'cap' : 'headband',
        accent: t.side === 'south' ? 0xffd23f : 0xfff8e8,
        hairStyle: t.side === 'south' ? 'spiky' : 'parted',
      });
      rig.place(t.pos, 0, Math.atan2(t.facing.x, t.facing.z));
      this.rigs.set(t.id, rig);
      this.scene.add(rig.group);
    }

    // Rubber ball + height-coded ring + ground shadow.
    this.scene.add(this.ball);

    this.ballRingMat = new THREE.MeshBasicMaterial({
      color: THROW_COLORS.high,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    this.ballRing = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.62, 24), this.ballRingMat);
    this.ballRing.rotation.x = -Math.PI / 2;
    this.ballRing.position.y = 0.04;
    this.scene.add(this.ballRing);

    this.ballShadow = new THREE.Mesh(
      new THREE.CircleGeometry(BALL_RADIUS * 1.05, 16),
      new THREE.MeshBasicMaterial({ color: 0x2b1d0e, transparent: true, opacity: 0.34 }),
    );
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.ballShadow.position.y = 0.025;
    this.scene.add(this.ballShadow);

    // Telegraph / aim raycast beam flat on the XZ plane, oriented along +Z so rotation.y = atan2(dx, dz).
    this.telegraphMat = new THREE.MeshBasicMaterial({
      color: THROW_COLORS.high,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    });
    const lineGeo = new THREE.PlaneGeometry(0.28, 1);
    lineGeo.rotateX(-Math.PI / 2);
    this.telegraphLine = new THREE.Mesh(lineGeo, this.telegraphMat);
    this.telegraphLine.visible = false;
    this.scene.add(this.telegraphLine);

    // Aim reticle for Thrower mode.
    this.aimReticle = new THREE.Mesh(
      new THREE.RingGeometry(0.38, 0.54, 24),
      new THREE.MeshBasicMaterial({ color: 0xfff8e8, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
    );
    this.aimReticle.rotation.x = -Math.PI / 2;
    this.aimReticle.position.y = 0.05;
    this.aimReticle.visible = false;
    this.scene.add(this.aimReticle);

    this.scene.add(this.particles.object);
  }

  onEvade(dodgerId: string, move: Exclude<EvasionKind, 'none'>, pos: Vec2, dir: Vec2): void {
    const rig = this.rigs.get(dodgerId);
    if (move === 'dash') {
      rig?.dodgeSlide(dir, 0.26);
      this.particles.burst(pos, { count: 10, color: 0xf4e3c1, speed: 2.6, up: 1.4, life: 0.35, size: 0.12 });
    } else if (move === 'jump') {
      rig?.squash();
      this.particles.burst(pos, { count: 8, color: 0xfff8e8, speed: 1.8, up: 1.2, life: 0.3, size: 0.1 });
    } else {
      rig?.squash();
    }
  }

  onThrow(throwerId: string, kind: ThrowKind, pos: Vec2): void {
    const rig = this.rigs.get(throwerId);
    rig?.throwSlipper(kind === 'fast');
    this.particles.burst(pos, {
      count: kind === 'fast' ? 14 : 8,
      color: THROW_COLORS[kind],
      speed: kind === 'fast' ? 3.5 : 2.0,
      up: 1.8,
      life: 0.35,
      size: 0.11,
      y: 0.8,
    });
  }

  onDodged(pos: Vec2, kind: ThrowKind): void {
    this.particles.burst(pos, {
      count: 14,
      color: THROW_COLORS[kind],
      speed: 2.8,
      up: 3.0,
      life: 0.45,
      size: 0.11,
      y: 0.9,
    });
  }

  onHit(dodgerId: string, pos: Vec2): void {
    this.rigs.get(dodgerId)?.recoil();
    this.particles.burst(pos, { count: 18, color: 0xe63946, speed: 3.6, up: 3.2, life: 0.5, size: 0.14, y: 0.8 });
  }

  onEliminated(dodgerId: string, pos: Vec2): void {
    this.rigs.get(dodgerId)?.startle();
    this.particles.burst(pos, { count: 24, color: 0xffd23f, speed: 4.0, up: 4.0, life: 0.65, size: 0.14, y: 0.9 });
  }

  sync(state: DodgeBallState, dt: number, aim: Vec2 | null, power: number): void {
    this.elapsed += dt;
    this.scenery.update(dt, this.elapsed);

    const player = state.dodgers.find(d => d.isPlayer) ?? state.throwers.find(t => t.isPlayer);
    if (player) this.marker.position.set(player.pos.x, 0.055, player.pos.z);
    const ball = state.ball;
    const dx = player ? player.pos.x - ball.pos.x : 0;
    const dz = player ? player.pos.z - ball.pos.z : 0;
    const danger = state.playerRole === 'dodger' && (ball.phase === 'winding' || ball.phase === 'flying')
      && dx * ball.aimDir.x + dz * ball.aimDir.z > 0 && Math.abs(dx * ball.aimDir.z - dz * ball.aimDir.x) < 0.95;
    this.marker.scale.setScalar(danger ? 1.22 + 0.14 * Math.sin(this.elapsed * 28) : 1);

    // Sync dodgers.
    for (const d of state.dodgers) {
      const rig = this.rigs.get(d.id);
      const pips = this.lifePips.get(d.id);
      if (!rig) continue;

      rig.group.visible = !d.out;
      if (pips) pips.group.visible = !d.out;
      if (d.out) continue;

      const face = Math.atan2(d.facing.x, d.facing.z);
      rig.setGuardStance(d.evasion === 'catch' || d.evasion === 'jump');
      rig.setCrouch(d.evasion === 'duck', dt);
      rig.place(d.pos, dt, face);
      rig.group.position.y = d.y;

      // Subtle blink during post-hit invulnerability.
      if (d.invuln > 0) {
        rig.group.visible = Math.floor(d.invuln * 16) % 2 === 0;
      }

      if (d.isPlayer) {
        this.playerDust.update(d.pos, dt);
      }

      if (pips) {
        pips.group.position.set(d.pos.x, d.y + (d.evasion === 'duck' ? -0.35 : 0), d.pos.z);
        pips.pips.forEach((pip, idx) => {
          pip.visible = idx < d.lives;
        });
      }
    }

    // Sync throwers.
    for (const t of state.throwers) {
      const rig = this.rigs.get(t.id);
      if (!rig) continue;
      const face = Math.atan2(t.facing.x, t.facing.z);
      const winding = ball.phase === 'winding' && ball.holderId === t.id;
      rig.setThrowCharge(winding ? 1 - ball.windupTimer / ball.windupDuration * (1 - ball.power) : t.isPlayer ? power : 0);
      rig.place(t.pos, dt, face);
      if (t.isPlayer) {
        this.playerDust.update(t.pos, dt);
      }
    }

    // Sync ball, height-coded ring, shadow, and telegraph beam.
    const b = state.ball;
    this.ball.position.set(b.pos.x, b.y, b.pos.z);
    if (b.phase === 'flying') {
      this.ball.rotation.x += dt * 14;
      this.ball.rotation.z += dt * 8;
    }

    const activeColor = THROW_COLORS[b.kind];
    this.trail.forEach((dot, i) => {
      dot.visible = b.phase === 'flying';
      dot.material.color.setHex(activeColor);
      const lag = (i + 1) * 0.017;
      dot.position.set(b.pos.x - b.vel.x * lag, b.y, b.pos.z - b.vel.z * lag);
    });
    this.ballRingMat.color.setHex(activeColor);
    const showRing = b.phase === 'winding' || b.phase === 'flying';
    this.ballRing.visible = showRing;
    this.ballRing.position.set(b.pos.x, 0.04, b.pos.z);
    const pulse = 1 + Math.sin(this.elapsed * 16) * 0.1;
    this.ballRing.scale.setScalar(b.kind === 'fast' ? 1.25 * pulse : pulse);

    // Shadow shrinks slightly as ball flies higher (visually reinforces High vs Low throws).
    this.ballShadow.position.set(b.pos.x, 0.025, b.pos.z);
    const shadowScale = Math.max(0.55, 1.15 - b.y * 0.35);
    this.ballShadow.scale.setScalar(shadowScale);

    // Windup telegraph raycast lane (and aim preview raycast when player holds the ball in Thrower mode).
    const playerThrower = state.playerRole === 'thrower'
      ? state.throwers.find((t) => t.isPlayer)
      : undefined;
    const showAimPreview = !!playerThrower && b.phase === 'held' && b.holderId === playerThrower.id;

    if (b.phase === 'winding') {
      const laneLen = rayLengthToCourt(b.pos, b.aimDir);
      this.telegraphLine.visible = true;
      this.telegraphMat.color.setHex(activeColor);
      this.telegraphLine.scale.set(1, 1, laneLen);
      this.telegraphLine.position.set(
        b.pos.x + b.aimDir.x * (laneLen * 0.5),
        0.04,
        b.pos.z + b.aimDir.z * (laneLen * 0.5),
      );
      this.telegraphLine.rotation.y = Math.atan2(b.aimDir.x, b.aimDir.z);
      this.telegraphMat.opacity = 0.3 + 0.38 * (1 - b.windupTimer / Math.max(0.01, b.windupDuration));
    } else if (showAimPreview && playerThrower) {
      const dir = playerThrower.facing;
      const laneLen = rayLengthToCourt(b.pos, dir);
      this.telegraphLine.visible = true;
      this.telegraphMat.color.setHex(0xfff8e8);
      this.telegraphLine.scale.set(0.65, 1, laneLen);
      this.telegraphLine.position.set(
        b.pos.x + dir.x * (laneLen * 0.5),
        0.04,
        b.pos.z + dir.z * (laneLen * 0.5),
      );
      this.telegraphLine.rotation.y = Math.atan2(dir.x, dir.z);
      this.telegraphMat.opacity = 0.36;
    } else {
      this.telegraphLine.visible = false;
    }

    // Aim reticle in Thrower mode.
    if (state.playerRole === 'thrower' && aim) {
      this.aimReticle.visible = true;
      this.aimReticle.position.set(aim.x, 0.05, aim.z);
    } else {
      this.aimReticle.visible = false;
    }

    this.particles.update(dt);
  }
}
