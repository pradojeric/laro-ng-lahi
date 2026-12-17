import * as THREE from 'three';
import type { Vec2 } from '../../core/types.js';
import { createStage } from '../../core/stage.js';
import { disposeObject } from '../../core/scene-manager.js';
import { createAmbientMotes, updateBanderitas, type AmbientMotesHandle } from '../../entities/ambient.js';
import { CharacterRig, type CharacterLook } from '../../entities/character.js';
import { DustTrail, Particles } from '../../entities/particles.js';
import { controlledRunner, lockedTarget } from './guidance.js';
import { BASES, DIAMOND, HOME, distFromHome } from './diamond.js';
import { BALL, kickTimingTier, type BallState, type KickTiming } from './ball.js';
import { battingTeam, type SipaBallState, type TeamSide, type ThrowTarget } from './sim.js';
import type { DerbyState } from './derby.js';
import { buildDiamondScenery } from './scenery.js';
import {
  applyKickOverlay, applyThrowOverlay, createKickAnim, createThrowAnim, type KickAnim, type ThrowAnim,
} from './animations.js';

interface ActorSlot { actorId: string | null; rig: CharacterRig; kick: KickAnim; throwAnim: ThrowAnim; dust: DustTrail; }
interface ShockwaveRing {
  mesh: THREE.Mesh; active: boolean; t: number; duration: number;
  startScale: number; endScale: number; baseOpacity: number;
}
interface RenderActor {
  id: string; team: TeamSide; pos: Vec2; vel: Vec2; facing: Vec2; sprinting: boolean; hasBall: boolean; charge?: number;
}

const BLUE_TEAM_LOOKS: CharacterLook[] = [
  { shirt: 0x2563eb, shorts: 0x1e293b, skin: 0xd19868, hair: 0x1e1612, accessory: 'cap', accent: 0xfacc15, hairStyle: 'spiky' },
  { shirt: 0x2563eb, shorts: 0x1e293b, skin: 0xc68858, hair: 0x241914, hairStyle: 'parted' },
  { shirt: 0x2563eb, shorts: 0x1e293b, skin: 0xdba577, hair: 0x1a1310, hairStyle: 'bob' },
  { shirt: 0x2563eb, shorts: 0x1e293b, skin: 0xbe7e4f, hair: 0x1f1713, hairStyle: 'spiky' },
  { shirt: 0x2563eb, shorts: 0x1e293b, skin: 0xd69f70, hair: 0x261b15, hairStyle: 'parted' },
];

const RED_TEAM_LOOKS: CharacterLook[] = [
  { shirt: 0xdc2626, shorts: 0x1f2937, skin: 0xc98c5c, hair: 0x1a1310, accessory: 'headband', accent: 0xfef08a, hairStyle: 'spiky' },
  { shirt: 0xdc2626, shorts: 0x1f2937, skin: 0xd8a274, hair: 0x221812, accessory: 'headband', accent: 0xf8fafc, hairStyle: 'parted' },
  { shirt: 0xdc2626, shorts: 0x1f2937, skin: 0xbf8052, hair: 0x18110e, accessory: 'headband', accent: 0xfef08a, hairStyle: 'bob' },
  { shirt: 0xdc2626, shorts: 0x1f2937, skin: 0xd19868, hair: 0x261a14, accessory: 'headband', accent: 0xf8fafc, hairStyle: 'spiky' },
  { shirt: 0xdc2626, shorts: 0x1f2937, skin: 0xc38556, hair: 0x1c1512, accessory: 'headband', accent: 0xfef08a, hairStyle: 'parted' },
];

function flatRing(inner: number, outer: number, color: number, opacity: number, segs = 32): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(inner, outer, segs),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  return m;
}

function createBallTexture(golden: boolean): THREE.CanvasTexture | undefined {
  if (typeof document === 'undefined') return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;
  const sw = 128 / 6;
  const [primary, secondary, seam] = golden ? ['#f7b801', '#fff6cc', '#c27803'] : ['#7c3aed', '#6d28d9', '#4c1d95'];
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 === 0 ? primary : secondary;
    ctx.fillRect(i * sw, 0, sw + 1, 64);
    ctx.fillStyle = seam;
    ctx.fillRect(i * sw, 0, 2, 64);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  ctx.fillRect(0, 31, 128, 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** Dashed ground aim arrow (3 dashes + chevron head) pointing along +Z in local space. */
function createAimArrow(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffd23f, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false,
  });
  for (const z of [1.0, 2.0, 3.0]) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.56), mat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(0, 0.036, z);
    g.add(dash);
  }
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.52);
  shape.lineTo(0.38, -0.18);
  shape.lineTo(-0.38, -0.18);
  shape.closePath();
  const head = new THREE.Mesh(new THREE.ShapeGeometry(shape), mat);
  head.rotation.x = Math.PI / 2;
  head.position.set(0, 0.038, 3.85);
  g.add(head);
  g.userData.mat = mat;
  return g;
}

export class SipaBallView {
  readonly scene: THREE.Scene;
  /** Tall scenery props that OcclusionCutout can fade when hiding the active player. */
  readonly props: THREE.Object3D[] = [];

  private readonly banderitas: THREE.Group[];
  private readonly motes: AmbientMotesHandle;
  private readonly particles = new Particles();
  private readonly teamPools: Record<TeamSide, ActorSlot[]>;
  private readonly actorSlotById = new Map<string, ActorSlot>();

  private readonly ballRoot = new THREE.Group();
  private readonly ballMesh: THREE.Mesh;
  private readonly normalBallMat: THREE.MeshStandardMaterial;
  private readonly goldenBallMat: THREE.MeshStandardMaterial;
  private readonly ballShadow: THREE.Mesh;
  private readonly dropLine: THREE.Mesh;

  private readonly timingGroup = new THREE.Group();
  private readonly approach = new THREE.Group();
  private readonly nextBaseMarker = flatRing(1.04, 1.28, 0xffd23f, 0.96, 4);
  private readonly timingOuter: THREE.Mesh;
  private readonly timingInner: THREE.Mesh;
  private readonly landingGroup = new THREE.Group();
  private readonly landingOuter: THREE.Mesh;
  private readonly landingInner: THREE.Mesh;
  private readonly activeRing: THREE.Mesh;
  private readonly aimArrow: THREE.Group;
  private readonly lockOnGroup = new THREE.Group();
  private readonly lockOnOuter: THREE.Mesh;
  private readonly lockOnInner: THREE.Mesh;

  private readonly shockwaves: ShockwaveRing[] = [];
  private shockwaveCursor = 0;
  private animTime = 0;
  private trailTimer = 0;
  private lastGolden = false;

  constructor() {
    this.scene = createStage({
      size: 22, groundColor: 0xc2b296, mood: 'afternoon', groundTexture: 'plaza', groundRepeat: 40, fog: true,
    });
    const scenery = buildDiamondScenery(this.scene);
    this.props.push(...scenery.props);
    this.banderitas = scenery.banderitas;
    this.motes = createAmbientMotes(20, 'dust', 50);
    this.scene.add(this.motes.group, this.particles.object);

    // 10 CharacterRig instances: 5 Blue (player) + 5 Red (rival).
    const makePool = (looks: CharacterLook[]): ActorSlot[] =>
      looks.map((look) => {
        const rig = new CharacterRig(look);
        rig.group.visible = false;
        this.scene.add(rig.group);
        return {
          actorId: null, rig,
          kick: createKickAnim(),
          throwAnim: createThrowAnim(),
          dust: new DustTrail(this.particles),
        };
      });
    this.teamPools = { player: makePool(BLUE_TEAM_LOOKS), rival: makePool(RED_TEAM_LOOKS) };

    // Classic purple rubber bolang goma + golden Bolang Ginto variant (sized to BALL.radius).
    const normalTex = createBallTexture(false);
    const goldenTex = createBallTexture(true);
    this.normalBallMat = new THREE.MeshStandardMaterial({
      color: normalTex ? 0xffffff : 0x7c3aed, ...(normalTex ? { map: normalTex } : {}), roughness: 0.44, metalness: 0.04,
    });
    this.goldenBallMat = new THREE.MeshStandardMaterial({
      color: goldenTex ? 0xffffff : 0xffd23f, ...(goldenTex ? { map: goldenTex } : {}),
      emissive: 0xffb703, emissiveIntensity: 0.52, roughness: 0.3, metalness: 0.35,
    });
    this.ballMesh = new THREE.Mesh(new THREE.SphereGeometry(BALL.radius, 18, 14), this.normalBallMat);
    this.ballMesh.castShadow = true;
    this.ballMesh.receiveShadow = true;
    this.ballRoot.add(this.ballMesh);
    this.scene.add(this.ballRoot);

    this.ballShadow = new THREE.Mesh(
      new THREE.CircleGeometry(BALL.radius * 1.25, 22),
      new THREE.MeshBasicMaterial({ color: 0x16120c, transparent: true, opacity: 0.5, depthWrite: false }),
    );
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.ballShadow.position.y = 0.022;
    this.dropLine = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 1, 6),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.36, depthWrite: false }),
    );
    this.scene.add(this.ballShadow, this.dropLine);

    // Home-plate kick timing ring (good outer + sweet inner).
    this.timingGroup.position.set(HOME.x, 0.028, HOME.z);
    this.timingOuter = flatRing(DIAMOND.timingGoodRadius - 0.1, DIAMOND.timingGoodRadius, 0xffffff, 0.65, 36);
    this.timingInner = flatRing(DIAMOND.timingSweetRadius - 0.08, DIAMOND.timingSweetRadius, 0x2ee66b, 0.78, 28);
    // Gaps between the four arcs keep the pitch lane and aim arrow clear.
    const arc = new THREE.RingGeometry(0.91, 1, 12, 1, -Math.PI / 8, Math.PI / 4);
    const ink = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false });
    for (let i = 0; i < 4; i++) {
      const tick = new THREE.Mesh(arc, ink);
      tick.rotation.x = -Math.PI / 2;
      tick.rotation.z = i * Math.PI / 2;
      this.approach.add(tick);
    }
    this.approach.position.y = 0.016;
    this.timingGroup.add(this.timingOuter, this.timingInner, this.approach);
    this.nextBaseMarker.visible = false;
    this.scene.add(this.nextBaseMarker);
    this.timingGroup.visible = false;
    this.scene.add(this.timingGroup);

    // Pulsing fly-ball landing target ring.
    this.landingGroup.position.y = 0.03;
    this.landingOuter = flatRing(0.68, 0.84, 0xffd23f, 0.85, 32);
    this.landingInner = flatRing(0.32, 0.44, 0xffffff, 0.9, 24);
    const dot = new THREE.Mesh(
      new THREE.CircleGeometry(0.12, 14),
      new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.95, depthWrite: false }),
    );
    dot.rotation.x = -Math.PI / 2;
    this.landingGroup.add(this.landingOuter, this.landingInner, dot);
    this.landingGroup.visible = false;
    this.scene.add(this.landingGroup);

    // Controlled player highlight ring, lock-on throw target ring & ground aim arrow.
    this.activeRing = flatRing(0.56, 0.74, 0x38bdf8, 0.9, 32);
    this.activeRing.visible = false;
    this.aimArrow = createAimArrow();
    this.aimArrow.visible = false;
    this.lockOnGroup.position.y = 0.035;
    this.lockOnOuter = flatRing(0.72, 0.92, 0x10b981, 0.92, 32);
    this.lockOnInner = flatRing(0.38, 0.5, 0x38bdf8, 0.95, 28);
    this.lockOnGroup.add(this.lockOnOuter, this.lockOnInner);
    this.lockOnGroup.visible = false;
    this.scene.add(this.activeRing, this.aimArrow, this.lockOnGroup);

    for (let i = 0; i < 6; i++) {
      const mesh = flatRing(0.34, 0.48, 0xffd23f, 0, 28);
      mesh.visible = false;
      this.scene.add(mesh);
      this.shockwaves.push({ mesh, active: false, t: 0, duration: 0.34, startScale: 0.4, endScale: 2.5, baseOpacity: 0.9 });
    }
  }

  private spawnShockwave(pos: Vec2, y: number, color: number, endScale: number, duration: number, opacity = 0.9): void {
    const sw = this.shockwaves[this.shockwaveCursor];
    this.shockwaveCursor = (this.shockwaveCursor + 1) % this.shockwaves.length;
    Object.assign(sw, { active: true, t: 0, duration, startScale: 0.38, endScale, baseOpacity: opacity });
    sw.mesh.position.set(pos.x, Math.max(0.06, y), pos.z);
    sw.mesh.scale.setScalar(0.38);
    const mat = sw.mesh.material as THREE.MeshBasicMaterial;
    mat.color.setHex(color);
    mat.opacity = opacity;
    sw.mesh.visible = true;
  }

  onKick(actorId: string, tier: KickTiming, pos: Vec2, isGolden = false): void {
    const slot = this.actorSlotById.get(actorId);
    if (slot) {
      Object.assign(slot.kick, {
        active: true, t: 0, tier, duration: tier === 'sweet' ? 0.34 : 0.24, foot: slot.kick.foot === 0 ? 1 : 0,
      });
      slot.rig.squash();
    }
    const col = isGolden ? 0xffd23f : tier === 'sweet' ? 0x2ee66b : 0xf8f1dc;
    this.spawnShockwave(pos, 0.14, col, tier === 'sweet' ? 2.8 : 1.9, tier === 'sweet' ? 0.36 : 0.25);
    this.particles.burst(pos, {
      count: tier === 'sweet' ? 18 : 10, color: col, speed: tier === 'sweet' ? 3.4 : 2.0,
      up: tier === 'sweet' ? 3.8 : 2.2, life: 0.5, size: tier === 'sweet' ? 0.12 : 0.09, y: 0.28,
    });
  }

  onThrow(actorId: string, pos: Vec2, target?: Vec2): void {
    const slot = this.actorSlotById.get(actorId);
    if (slot) {
      const faceYaw = target ? Math.atan2(target.x - pos.x, target.z - pos.z) : null;
      Object.assign(slot.throwAnim, { active: true, t: 0, duration: 0.36, kind: 'throw', faceYaw });
      slot.rig.throwSlipper(true);
    }
    this.particles.burst(pos, { count: 6, color: 0xf7f4ea, speed: 1.4, up: 1.4, life: 0.3, size: 0.08, y: 1.0 });
  }
  onPitch(pitcherId: string, from: Vec2, target: Vec2 = HOME): void {
    const slot = this.actorSlotById.get(pitcherId);
    if (slot) {
      const faceYaw = Math.atan2(target.x - from.x, target.z - from.z);
      Object.assign(slot.throwAnim, { active: true, t: 0, duration: 0.38, kind: 'pitch', faceYaw });
      slot.rig.setThrowCharge(0);
    }
    this.particles.burst(from, { count: 5, color: 0xd9c49a, speed: 1.1, up: 0.8, life: 0.28, size: 0.07, y: 0.22 });
  }
  onFlyCatch(fielderId: string, pos: Vec2): void {
    this.actorSlotById.get(fielderId)?.rig.celebrate();
    this.spawnShockwave(pos, 0.15, 0x38bdf8, 2.4, 0.32);
    this.particles.burst(pos, { count: 16, color: 0x38bdf8, speed: 2.6, up: 3.2, life: 0.52, size: 0.11, y: 1.0 });
  }
  onPegOut(runnerId: string, pos: Vec2): void {
    this.actorSlotById.get(runnerId)?.rig.recoil();
    this.spawnShockwave(pos, 0.6, 0xef4444, 2.6, 0.34);
    this.particles.burst(pos, { count: 20, color: 0xef4444, speed: 3.4, up: 3.2, life: 0.55, size: 0.12, y: 0.8 });
  }
  onHomeRun(pos: Vec2, isGolden = false): void {
    this.spawnShockwave(pos, 0.3, isGolden ? 0xffd23f : 0x2ee66b, 4.2, 0.5, 0.95);
    this.particles.burst(pos, { count: 28, color: 0xffd23f, speed: 4.2, up: 5.5, life: 0.75, size: 0.14, y: 1.2 });
    this.particles.burst(pos, { count: 16, color: 0xe63946, speed: 3.5, up: 4.6, life: 0.65, size: 0.12, y: 1.0 });
  }
  onRunScored(team: TeamSide, pos: Vec2): void {
    const col = team === 'player' ? 0xffd23f : 0xe63946;
    this.spawnShockwave(pos, 0.12, col, 2.5, 0.36);
    this.particles.burst(pos, { count: 16, color: col, speed: 2.6, up: 4.0, life: 0.6, size: 0.11, y: 0.9 });
  }
  onOut(actorId: string, pos: Vec2): void {
    this.actorSlotById.get(actorId)?.rig.recoil();
    this.particles.burst(pos, { count: 10, color: 0xd9c49a, speed: 1.8, up: 1.8, life: 0.42, size: 0.09, y: 0.2 });
  }
  onFoul(pos: Vec2): void {
    this.spawnShockwave(pos, 0.08, 0xf59e0b, 1.8, 0.28, 0.75);
    this.particles.burst(pos, { count: 10, color: 0xf59e0b, speed: 1.8, up: 2.0, life: 0.4, size: 0.09, y: 0.15 });
  }

  /** Syncs the 3D scene to a 5v5 Match state snapshot. */
  syncMatch(state: Readonly<SipaBallState>, dt: number): void {
    const actors: RenderActor[] = [
      ...state.fielders.map((f) => ({
        id: f.id, team: f.team, pos: f.pos, vel: f.vel, facing: f.facing, sprinting: f.sprinting, hasBall: f.hasBall,
        charge: state.phase === 'ready' && state.pitchCharging && f.hasBall && f.role === 'pitcher' ? state.pitchCharge : 0,
      })),
      ...state.runners.filter((r) => r.active).map((r) => ({
        id: r.id, team: r.team, pos: r.pos, vel: r.vel, facing: r.facing, sprinting: r.sprinting, hasBall: false,
      })),
    ];
    const playerBatting = battingTeam(state) === 'player';
    const showTiming = playerBatting && (state.phase === 'ready' || state.phase === 'pitch');

    const runner = controlledRunner(state);
    this.nextBaseMarker.visible = !!runner;
    if (runner) {
      const base = BASES[runner.targetBase];
      this.nextBaseMarker.position.set(base.x, 0.045, base.z);
    }
    const target = lockedTarget(state);
    let aimOrigin: Vec2 | null = null;
    let aimDir: Vec2 = state.aimDir;
    let aimScale = 1;
    let aimColor = 0xffd23f;
    if (showTiming) {
      aimOrigin = HOME;
      aimColor = 0x2ee66b;
    } else if (!playerBatting && (state.phase === 'ready' || state.phase === 'live')) {
      const holder = state.fielders.find((f) => f.hasBall && f.team === 'player');
      if (holder) {
        aimOrigin = holder.pos;
        if (target) {
          const dx = target.pos.x - holder.pos.x;
          const dz = target.pos.z - holder.pos.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.1) aimDir = { x: dx, z: dz };
          aimScale = Math.min(1.55, Math.max(0.55, dist / 4.2));
          aimColor = target.kind === 'runner' ? 0xf97316 : 0x10b981;
        } else {
          aimScale = state.phase === 'ready' ? 0.75 + state.pitchCharge * 0.65 : 1.05;
          aimColor = 0x38bdf8;
        }
      }
    }
    this.syncCommon(
      actors, state.ball, state.controlledId, showTiming, aimOrigin, aimDir, aimScale, aimColor, target, dt,
    );
  }

  /** Syncs the 3D scene to a Kick Derby state snapshot. */
  syncDerby(state: Readonly<DerbyState>, dt: number): void {
    const actors: RenderActor[] = [
      {
        id: 'derby-pitcher', team: 'rival', pos: state.pitcherPos, vel: { x: 0, z: 0 },
        facing: { x: HOME.x - state.pitcherPos.x, z: HOME.z - state.pitcherPos.z },
        sprinting: false, hasBall: state.ball.mode === 'held',
      },
      {
        id: 'derby-batter', team: 'player', pos: state.batterPos, vel: { x: 0, z: 0 },
        facing: state.aimDir, sprinting: false, hasBall: false,
      },
    ];
    const showTiming = state.phase === 'ready' || state.phase === 'pitch';
    this.syncCommon(
      actors, state.ball, 'derby-batter', showTiming, showTiming ? HOME : null,
      state.aimDir, 1.05, state.isGoldenPitch ? 0xffd23f : 0x2ee66b, null, dt,
    );
  }

  private syncCommon(
    actors: ReadonlyArray<RenderActor>, ball: Readonly<BallState>, controlledId: string | null,
    showTiming: boolean, aimOrigin: Vec2 | null, aimDir: Vec2, aimScale: number, aimColor: number,
    throwTarget: Readonly<ThrowTarget> | null, dt: number,
  ): void {
    this.animTime += dt;
    this.syncActors(actors, controlledId, dt);
    this.syncBall(ball, dt);
    this.syncTimingRing(ball, showTiming);
    this.syncLandingRing(ball);
    this.syncAimArrow(aimOrigin, aimDir, aimScale, aimColor);
    this.syncLockOnRing(throwTarget);
    this.updateShockwaves(dt);
    for (const b of this.banderitas) updateBanderitas(b, this.animTime);
    this.motes.update(dt);
    this.particles.update(dt);
  }

  private syncActors(actors: ReadonlyArray<RenderActor>, controlledId: string | null, dt: number): void {
    const activeIds = new Set(actors.map((a) => a.id));
    for (const team of ['player', 'rival'] as const) {
      for (const slot of this.teamPools[team]) {
        if (slot.actorId && !activeIds.has(slot.actorId)) {
          this.actorSlotById.delete(slot.actorId);
          slot.actorId = null;
          slot.kick.active = false;
          slot.throwAnim.active = false;
          slot.throwAnim.faceYaw = null;
          slot.rig.setThrowCharge(0);
          slot.rig.group.visible = false;
        }
      }
    }
    let controlledPos: Vec2 | null = null;
    for (const a of actors) {
      let slot = this.actorSlotById.get(a.id);
      if (!slot) {
        slot = this.teamPools[a.team].find((s) => s.actorId === null);
        if (!slot) continue;
        slot.actorId = a.id;
        this.actorSlotById.set(a.id, slot);
      }
      slot.rig.group.visible = true;
      slot.rig.setSprinting(a.sprinting);
      slot.rig.setCarrying(a.hasBall && !slot.throwAnim.active);
      slot.rig.setThrowCharge(a.charge ?? 0, (a.charge ?? 0) > 0.72);
      const moving = Math.hypot(a.vel.x, a.vel.z) > 0.25;
      const lockedFace = slot.throwAnim.active && slot.throwAnim.faceYaw !== null
        ? slot.throwAnim.faceYaw
        : slot.kick.active || !moving ? Math.atan2(a.facing.x, a.facing.z) : undefined;
      slot.rig.place(a.pos, dt, lockedFace);
      applyKickOverlay(slot.rig, slot.kick, dt);
      applyThrowOverlay(slot.rig, slot.throwAnim, dt);
      slot.dust.update(a.pos, dt);
      if (a.id === controlledId) controlledPos = a.pos;
    }
    this.activeRing.visible = controlledPos !== null;
    if (controlledPos) {
      this.activeRing.position.set(controlledPos.x, 0.034, controlledPos.z);
      this.activeRing.scale.setScalar(1 + Math.sin(this.animTime * 6.5) * 0.07);
    }
  }

  private syncBall(ball: Readonly<BallState>, dt: number): void {
    if (ball.isGolden !== this.lastGolden) {
      this.lastGolden = ball.isGolden;
      this.ballMesh.material = ball.isGolden ? this.goldenBallMat : this.normalBallMat;
    }
    this.ballRoot.position.set(ball.pos.x, Math.max(BALL.radius, ball.y), ball.pos.z);

    const sq = ball.squash;
    const isAir = ball.y > BALL.radius + 0.08;
    const sx = isAir ? 1 - sq * 0.18 : 1 + sq * 0.26;
    const sy = isAir ? 1 + sq * 0.24 : 1 - sq * 0.26;
    this.ballMesh.scale.set(sx, sy, sx);

    const speed = Math.hypot(ball.vel.x, ball.vel.z);
    if (speed > 0.15) {
      this.ballRoot.rotation.y = Math.atan2(ball.vel.x, ball.vel.z);
      this.ballMesh.rotation.x = ball.spin;
    } else if (ball.isGolden) {
      this.ballMesh.rotation.y += dt * 2.2;
    }

    if ((ball.isGolden || (ball.mode === 'kicked' && speed > 10)) && ball.mode !== 'held') {
      this.trailTimer -= dt;
      if (this.trailTimer <= 0) {
        this.trailTimer = ball.isGolden ? 0.04 : 0.06;
        this.particles.burst(ball.pos, {
          count: 1, color: ball.isGolden ? 0xffd23f : 0xf8f1dc, speed: 0.4, up: 0.35,
          life: 0.28, size: ball.isGolden ? 0.1 : 0.075, y: Math.max(0.2, ball.y), gravity: 1.5,
        });
      }
    }

    this.ballShadow.position.set(ball.pos.x, 0.022, ball.pos.z);
    const heightScale = Math.max(0.4, 1 - (ball.y - BALL.radius) * 0.08);
    this.ballShadow.scale.setScalar(heightScale);
    (this.ballShadow.material as THREE.MeshBasicMaterial).opacity = 0.5 * heightScale;

    const showDrop = ball.mode !== 'held' && ball.y > 0.7;
    this.dropLine.visible = showDrop;
    if (showDrop) {
      this.dropLine.position.set(ball.pos.x, ball.y * 0.5, ball.pos.z);
      this.dropLine.scale.set(1, ball.y, 1);
    }
  }

  private syncTimingRing(ball: Readonly<BallState>, visible: boolean): void {
    this.timingGroup.visible = visible;
    if (!visible) return;
    const tier = kickTimingTier(ball);
    const reduced = document.documentElement.dataset.reducedMotion === 'true';
    this.approach.visible = ball.mode === 'pitched' && tier !== 'late' && (!reduced || tier === 'good' || tier === 'sweet');
    if (this.approach.visible) {
      const distance = distFromHome(ball.pos);
      const radius = tier === 'sweet' ? DIAMOND.timingSweetRadius
        : reduced ? DIAMOND.timingGoodRadius : Math.min(3, distance);
      this.approach.scale.setScalar(radius + 0.18);
    }
    const outerMat = this.timingOuter.material as THREE.MeshBasicMaterial;
    const innerMat = this.timingInner.material as THREE.MeshBasicMaterial;
    outerMat.color.setHex(tier === 'sweet' ? 0x2ee66b : tier === 'good' ? 0xffd23f : 0xf8f6f0);
    outerMat.opacity = tier === 'sweet' ? 0.96 : tier === 'good' ? 0.88 : 0.52;
    innerMat.color.setHex(tier === 'sweet' ? 0x2ee66b : 0x94a3b8);
    innerMat.opacity = tier === 'sweet' ? 1.0 : 0.6;
    // One lit ring for good contact, two for the sweet spot.
    this.timingInner.visible = tier !== 'good';
  }

  private syncLandingRing(ball: Readonly<BallState>): void {
    const show = ball.mode === 'kicked' && ball.landingPos !== null && ball.bounces === 0;
    this.landingGroup.visible = show;
    if (!show || !ball.landingPos) return;
    this.landingGroup.position.set(ball.landingPos.x, 0.03, ball.landingPos.z);
    this.landingOuter.scale.setScalar(0.65 + Math.min(1.4, ball.landingTime * 0.9));
    this.landingInner.scale.setScalar(1 + Math.sin(this.animTime * 14) * 0.08);
  }

  private syncAimArrow(origin: Vec2 | null, dir: Vec2, scale: number, color: number): void {
    this.aimArrow.visible = origin !== null;
    if (!origin) return;
    this.aimArrow.position.set(origin.x, 0, origin.z);
    this.aimArrow.rotation.y = Math.atan2(dir.x, dir.z);
    this.aimArrow.scale.set(1, 1, scale);
    (this.aimArrow.userData.mat as THREE.MeshBasicMaterial).color.setHex(color);
  }

  private syncLockOnRing(target: Readonly<ThrowTarget> | null): void {
    this.lockOnGroup.visible = target !== null;
    if (!target) return;
    this.lockOnGroup.position.set(target.pos.x, 0.035, target.pos.z);
    const isPeg = target.kind === 'runner';
    const pulse = 1 + Math.sin(this.animTime * 11) * 0.1;
    this.lockOnOuter.scale.setScalar(pulse);
    this.lockOnInner.scale.setScalar(1 - Math.sin(this.animTime * 11) * 0.07);
    (this.lockOnOuter.material as THREE.MeshBasicMaterial).color.setHex(isPeg ? 0xf97316 : 0x10b981);
    (this.lockOnInner.material as THREE.MeshBasicMaterial).color.setHex(isPeg ? 0xfbbf24 : 0x38bdf8);
  }

  private updateShockwaves(dt: number): void {
    for (const sw of this.shockwaves) {
      if (!sw.active) continue;
      sw.t += dt;
      if (sw.t >= sw.duration) { sw.active = false; sw.mesh.visible = false; continue; }
      const p = sw.t / sw.duration;
      sw.mesh.scale.setScalar(sw.startScale + (sw.endScale - sw.startScale) * (1 - (1 - p) * (1 - p)));
      (sw.mesh.material as THREE.MeshBasicMaterial).opacity = sw.baseOpacity * (1 - p);
    }
  }

  dispose(): void {
    const inactive = this.ballMesh.material === this.goldenBallMat ? this.normalBallMat : this.goldenBallMat;
    inactive.map?.dispose();
    inactive.dispose();
    disposeObject(this.scene);
  }
}
