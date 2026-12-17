import * as THREE from 'three';
import { add, angleOf, directionTo, scale } from '../../core/vec2';
import { cameraSide, insideRing } from './footwork';
import { createStage } from '../../core/stage';
import { disposeObject } from '../../core/scene-manager';
import { CharacterRig, type CharacterLook } from '../../entities/character';
import { Particles } from '../../entities/particles';
import { buildStreetBoxingScenery, type StreetBoxingScenery } from './scenery';
import {
  HAYMAKER_MAX_CHARGE,
  MAX_STAMINA,
  MAT_HEIGHT,
  PARRY_WINDOW,
  RING_HALF,
  TIRED_STAMINA,
  type BoxingEvent,
  type FighterId,
  type FighterState,
  type StreetBoxingState,
} from './types';

const PLAYER_LOOK: CharacterLook = {
  shirt: 0xd62828,
  shorts: 0x1e293b,
  hairStyle: 'spiky',
  accessory: 'headband',
  accent: 0xffd23f,
};
const PLAYER_GLOVE_COLOR = 0xd62828;

interface BoxerVisual {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  barGroup: THREE.Group;
  rig: CharacterRig;
  leftGlove: THREE.Group;
  rightGlove: THREE.Group;
  leftGloveMat: THREE.MeshStandardMaterial;
  rightGloveMat: THREE.MeshStandardMaterial;
  parryRing: THREE.Mesh;
  parryRingMat: THREE.MeshBasicMaterial;
  dizzyGroup: THREE.Group;
  hpFill: THREE.Mesh;
  /** Faded segment showing how far HP can still recover (the damage ceiling). */
  ceilFill: THREE.Mesh;
  stamFill: THREE.Mesh;
  stamBarMat: THREE.MeshBasicMaterial;
  hpBarMat: THREE.MeshBasicMaterial;
  lungeVisual: number;
  slipVisual: number;
  hurtFlash: number;
  downVisual: number;
}

export function makeGlove(mat: THREE.MeshStandardMaterial): THREE.Group {
  const g = new THREE.Group();
  const main = new THREE.Mesh(new THREE.SphereGeometry(0.165, 14, 12), mat);
  main.scale.set(0.95, 0.92, 1.18);
  main.castShadow = true;
  g.add(main);

  // Thumb pad on inner side
  const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), mat);
  thumb.position.set(0.09, -0.02, 0.04);
  g.add(thumb);

  // White wrist tape cuff
  const cuff = new THREE.Mesh(
    new THREE.CylinderGeometry(0.095, 0.105, 0.13, 12),
    new THREE.MeshStandardMaterial({ color: 0xf8f5eb, roughness: 0.65 }),
  );
  cuff.rotation.x = Math.PI / 2;
  cuff.position.set(0, 0, -0.15);
  cuff.castShadow = true;
  g.add(cuff);

  return g;
}

const HAYMAKER_GLOW = 0xfff0a0;
/** Saturated so the ground ring stands out on the pale mat. */
const HAYMAKER_RING = 0xff5a00;

/** How far a body shot's glove drops below the head-shot path, at full extension. */
const BODY_GLOVE_DROP = 0.38;

/** How far the stretched forearm stops short of the glove center, so it ends inside the wrist cuff. */
const GLOVE_WRIST_GAP = 0.13;
const _leftGloveWorld = new THREE.Vector3();
const _rightGloveWorld = new THREE.Vector3();
const _shoulderWorld = new THREE.Vector3();
const _aimWorld = new THREE.Vector3();

/** The rig's arms reach to the gloves (hiding its bare hands) and each glove's cuff turns toward its shoulder. */
function attachArmsToGloves(v: BoxerVisual): void {
  v.leftGlove.getWorldPosition(_leftGloveWorld);
  v.rightGlove.getWorldPosition(_rightGloveWorld);
  // Rig arm 0 sits on local -x, matching the left glove; arm 1 on +x matches the right glove.
  v.rig.reachArmsTo([_leftGloveWorld, _rightGloveWorld], GLOVE_WRIST_GAP);

  const pairs: [THREE.Group, THREE.Vector3, 0 | 1][] = [
    [v.leftGlove, _leftGloveWorld, 0],
    [v.rightGlove, _rightGloveWorld, 1],
  ];
  for (const [glove, gloveWorld, armIndex] of pairs) {
    v.rig.shoulderWorldPosition(armIndex, _shoulderWorld);
    // Object3D.lookAt aims local +z at the point; the cuff sits on -z, so aim away from the shoulder.
    glove.lookAt(_aimWorld.copy(gloveWorld).multiplyScalar(2).sub(_shoulderWorld));
  }
}

function buildBoxerVisual(look: CharacterLook, gloveColor: number, isPlayer: boolean): BoxerVisual {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  // YXZ ensures yaw (facing opponent) is applied before pitch (knockdown fall backward) and roll (slip lean).
  bodyPivot.rotation.order = 'YXZ';
  root.add(bodyPivot);

  const rig = new CharacterRig(look);
  bodyPivot.add(rig.group);

  const leftGloveMat = new THREE.MeshStandardMaterial({ color: gloveColor, roughness: 0.36, metalness: 0.06 });
  const rightGloveMat = new THREE.MeshStandardMaterial({ color: gloveColor, roughness: 0.36, metalness: 0.06 });
  const leftGlove = makeGlove(leftGloveMat);
  const rightGlove = makeGlove(rightGloveMat);
  rightGlove.scale.x = -1;
  bodyPivot.add(leftGlove, rightGlove);

  // Golden ring shown briefly during active parry window
  const parryRingMat = new THREE.MeshBasicMaterial({
    color: 0xffd23f,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
  });
  const parryRing = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.62, 24), parryRingMat);
  parryRing.rotation.x = -Math.PI / 2;
  parryRing.position.y = 0.12;
  root.add(parryRing);

  // Spinning golden stars when staggered
  const dizzyGroup = new THREE.Group();
  dizzyGroup.position.y = 1.62;
  dizzyGroup.visible = false;
  const starMat = new THREE.MeshBasicMaterial({ color: 0xffd23f });
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2;
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.07, 0), starMat);
    star.position.set(Math.cos(angle) * 0.34, 0, Math.sin(angle) * 0.34);
    dizzyGroup.add(star);
  }
  root.add(dizzyGroup);

  // Overhead diegetic HP & Stamina bar, turned toward the broadcast camera on the ring's +x side
  const barGroup = new THREE.Group();
  barGroup.position.set(0, 1.92, 0);
  barGroup.rotation.set(-0.12, Math.PI / 2, 0, 'YXZ');

  const bg = new THREE.Mesh(
    new THREE.PlaneGeometry(1.16, 0.22),
    new THREE.MeshBasicMaterial({ color: 0x2b1d0e, side: THREE.DoubleSide }),
  );
  barGroup.add(bg);

  const hpBarMat = new THREE.MeshBasicMaterial({
    color: isPlayer ? 0x2ec4b6 : 0xe63946,
    side: THREE.DoubleSide,
  });
  const ceilFill = new THREE.Mesh(
    new THREE.PlaneGeometry(1.06, 0.095),
    new THREE.MeshBasicMaterial({ color: isPlayer ? 0x1f6f68 : 0x7a2a31, side: THREE.DoubleSide }),
  );
  ceilFill.position.set(0, 0.038, 0.002);
  barGroup.add(ceilFill);

  const hpFill = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 0.095), hpBarMat);
  hpFill.position.set(0, 0.038, 0.004);
  barGroup.add(hpFill);

  const stamBarMat = new THREE.MeshBasicMaterial({ color: 0xffd23f, side: THREE.DoubleSide });
  const stamFill = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 0.055), stamBarMat);
  stamFill.position.set(0, -0.055, 0.004);
  barGroup.add(stamFill);

  root.add(barGroup);

  return {
    root,
    bodyPivot,
    barGroup,
    rig,
    leftGlove,
    rightGlove,
    leftGloveMat,
    rightGloveMat,
    parryRing,
    parryRingMat,
    dizzyGroup,
    hpFill,
    ceilFill,
    stamFill,
    stamBarMat,
    hpBarMat,
    lungeVisual: 0,
    slipVisual: 0,
    hurtFlash: 0,
    downVisual: 0,
  };
}

export class StreetBoxingView {
  readonly scene: THREE.Scene;

  private readonly scenery: StreetBoxingScenery;
  private readonly particles = new Particles();
  private readonly playerVis: BoxerVisual;
  private opponentVis: BoxerVisual;
  private currentChallengerIdx: number;
  private elapsed = 0;

  constructor(state: StreetBoxingState) {
    this.scene = createStage({
      size: 22,
      groundColor: 0x5c5e66,
      mood: 'golden-hour',
      groundTexture: 'asphalt',
      groundRepeat: 8,
    });
    this.scenery = buildStreetBoxingScenery(this.scene);
    this.particles.object.position.y = MAT_HEIGHT - 0.08;

    this.scene.add(this.particles.object);

    this.playerVis = buildBoxerVisual(PLAYER_LOOK, PLAYER_GLOVE_COLOR, true);
    this.scene.add(this.playerVis.root);

    this.currentChallengerIdx = state.challengerIndex;
    this.opponentVis = buildBoxerVisual(state.challenger.look, state.challenger.gloveColor, false);
    this.scene.add(this.opponentVis.root);
    this.scene.onBeforeRender = (_renderer, _scene, camera) => {
      this.scenery.frame(camera, this.playerVis.root.position, this.opponentVis.root.position);
    };
  }

  private visFor(id: FighterId): BoxerVisual {
    return id === 'player' ? this.playerVis : this.opponentVis;
  }

  onHit(hit: Extract<BoxingEvent, { kind: 'hit' }>): void {
    const { defender, counter, target, charge } = hit;
    const heavy = hit.punch !== 'jab' || counter !== 'none' || hit.combo >= 3 || charge > 0;
    const v = this.visFor(defender);
    v.hurtFlash = 0.24;
    v.rig.recoil();
    const pos = v.root.position;
    const color = counter !== 'none' ? 0xffd23f : heavy ? 0xff6b35 : 0xfff8e8;
    const y = target === 'body' ? 1.05 - BODY_GLOVE_DROP : 1.05;
    this.particles.burst(pos, {
      count: heavy ? 16 : 9, color, speed: heavy ? 3.8 : 2.4, up: 2.6, y,
      size: (heavy ? 0.14 : 0.09) + 0.04 * charge, life: 0.36,
    });
    if (target === 'head') {
      this.particles.burst(pos, { count: heavy ? 12 : 5, color: 0xc8f3ff, speed: 3, up: 2, y: y + 0.1, size: 0.035, life: 0.45 });
    }
    this.scenery.cheer(heavy ? 1.2 : 0.5);
  }

  onParry(defender: FighterId): void {
    const pos = this.visFor(defender).root.position;
    this.particles.burst({ x: pos.x, z: pos.z }, { count: 18, color: 0xffd23f, speed: 4.2, up: 3.0, y: 1.05, size: 0.12, life: 0.48 });
    this.scenery.cheer(1.4);
  }

  onBlock(defender: FighterId, guardBreak: boolean): void {
    const pos = this.visFor(defender).root.position;
    this.particles.burst(
      { x: pos.x, z: pos.z },
      { count: guardBreak ? 16 : 6, color: guardBreak ? 0xff4d4d : 0xd8cbb6, speed: guardBreak ? 3.6 : 1.8, up: 2.0, y: 1.0, size: 0.09, life: 0.35 },
    );
    if (guardBreak) this.scenery.cheer(1.1);
  }

  onSlipEvade(defender: FighterId): void {
    const pos = this.visFor(defender).root.position;
    this.particles.burst({ x: pos.x, z: pos.z }, { count: 8, color: 0x38bdf8, speed: 2.2, up: 1.8, y: 0.9, size: 0.08, life: 0.32 });
  }

  onDazed(fighter: FighterId): void {
    const pos = this.visFor(fighter).root.position;
    this.particles.burst({ x: pos.x, z: pos.z }, { count: 10, color: 0xffd23f, speed: 1.6, up: 2.2, y: 1.6, size: 0.08, life: 0.5 });
    this.scenery.cheer(1.0);
  }

  onKnockdown(defender: FighterId): void {
    const v = this.visFor(defender);
    v.rig.recoil();
    const pos = v.root.position;
    this.particles.burst({ x: pos.x, z: pos.z }, { count: 24, color: 0xffd23f, speed: 4.5, up: 3.4, y: 0.6, size: 0.14, life: 0.65 });
    this.scenery.cheer(2.0);
  }

  /** Cuts both fighters straight to their state's pose (slip, down) with no easing, e.g. at the start of a replay. */
  snapPose(state: StreetBoxingState): void {
    for (const [v, f] of [
      [this.playerVis, state.player],
      [this.opponentVis, state.opponent],
    ] as const) {
      v.slipVisual = f.slipTimer > 0 ? f.slipDir * 0.58 : 0;
      v.downVisual = f.down ? 1 : 0;
    }
  }

  /** Visual-only effects for an event shown again in a replay (no sound or HUD). */
  replayEvent(e: BoxingEvent): void {
    if (e.kind === 'hit') this.onHit(e);
    else if (e.kind === 'block') this.onBlock(e.defender, e.guardBreak);
    else if (e.kind === 'parry') this.onParry(e.defender);
    else if (e.kind === 'knockdown') this.onKnockdown(e.defender);
  }

  private syncBoxer(v: BoxerVisual, f: FighterState, state: StreetBoxingState, dt: number): void {
    // Smooth lateral slip offset
    const targetSlip = f.slipTimer > 0 ? f.slipDir * 0.58 : 0;
    v.slipVisual += (targetSlip - v.slipVisual) * Math.min(1, dt * 18);

    // Smooth knockdown drop
    const targetDown = f.down ? 1 : 0;
    v.downVisual += (targetDown - v.downVisual) * Math.min(1, dt * 10);

    v.hurtFlash = Math.max(0, v.hurtFlash - dt);

    const other = f.id === 'player' ? state.opponent : state.player;
    const forward = directionTo(f.pos, other.pos);
    const side = cameraSide(state.player.pos, state.opponent.pos);
    const feet = insideRing(add(f.pos, scale(forward, -0.35)), RING_HALF - 1);
    const standing = add(f.pos, scale(side, v.slipVisual));
    const pos = add(scale(standing, 1 - v.downVisual), scale(feet, v.downVisual));
    v.root.position.set(pos.x, MAT_HEIGHT, pos.z);
    v.barGroup.position.y = 1.92 - 0.88 * v.downVisual;
    v.barGroup.rotation.y = angleOf(side);
    const baseFacing = angleOf(forward);

    // Body pivot (YXZ order) handles boxing stance bob, slip lean, stagger wobble, and clean backward fall onto the mat.
    const bob = Math.sin(this.elapsed * 6.5 + (f.id === 'player' ? 0 : 2.1)) * 0.03;
    const staggerSway = f.staggerTimer > 0 && !f.down ? Math.sin(this.elapsed * 22) * 0.18 : 0;
    const fatigue = Math.max(0, 0.5 - f.hpCeiling / f.maxHp);
    const wobble = !f.down && !f.attack && !f.slipTimer && !state.over ? fatigue * 0.32 * Math.sin(this.elapsed * 5) : 0;
    const slipRoll = -v.slipVisual * 0.55 * (1 - v.downVisual);
    const hurtTilt = v.hurtFlash > 0 && !f.down ? -0.24 * (v.hurtFlash / 0.24) : 0;

    v.bodyPivot.rotation.set(
      hurtTilt - v.downVisual * (Math.PI * 0.47),
      baseFacing,
      slipRoll + staggerSway + wobble,
    );
    // Lift bodyPivot up as the fighter tips onto their back so torso & head rest ON the canvas instead of sinking through it.
    v.bodyPivot.position.set(0, Math.max(0, bob) * (1 - v.downVisual) + v.downVisual * 0.36, 0);

    // Drive facial expression from boxing combat state
    const isWinner = state.over && ((f.id === 'player' && state.won) || (f.id === 'opponent' && !state.won));
    if (f.down) {
      v.rig.setExpression('closed');
    } else if (v.hurtFlash > 0 || f.staggerTimer > 0) {
      v.rig.setExpression('surprised');
    } else if (isWinner) {
      v.rig.setExpression('joy');
    } else if (f.attack !== null || f.slipTimer > 0) {
      v.rig.setExpression('strain');
    } else {
      v.rig.setExpression('focused');
    }

    // Drive the rig's shuffle with actual travel. The parent already applies world translation.
    v.rig.setGuardStance(!f.down && !f.attack);
    v.rig.place(f.pos, dt, 0);
    v.rig.group.position.set(0, 0, 0);

    // Compute boxing glove positions in local fighter space (+z is forward toward opponent)
    let leftPos: [number, number, number] = [-0.26, 0.86, 0.34];
    let rightPos: [number, number, number] = [0.24, 0.82, 0.24];
    let leftGlow = 0;
    let rightGlow = 0;
    let leftColor = 0x38bdf8;
    let rightColor = 0xff6b35;

    if (f.down) {
      // Arms sprawled gently at the sides while down on the canvas
      leftPos = [-0.38, 0.48, 0.08];
      rightPos = [0.38, 0.48, 0.08];
    } else if (f.guarding && f.guardLow) {
      // Low guard: elbows in, gloves covering the belly
      leftPos = [-0.17, 0.62, 0.34];
      rightPos = [0.17, 0.62, 0.34];
    } else if (f.guarding || f.parryTimer > 0) {
      // High tight peek-a-boo guard in front of face
      const push = f.parryTimer > 0 ? 0.12 : 0;
      leftPos = [-0.15, 0.96, 0.38 + push];
      rightPos = [0.15, 0.96, 0.38 + push];
    } else if (f.staggerTimer > 0) {
      // Arms dropped wide when staggered
      leftPos = [-0.42, 0.58, 0.12];
      rightPos = [0.42, 0.58, 0.12];
    } else if (f.attack && !other.down) {
      const atk = f.attack;
      // A charging haymaker holds the fully wound-up pose (extra pull-back and glow are added below).
      const phase = atk.phase === 'charge' ? 'windup' : atk.phase;
      const windP = atk.phase === 'windup' ? 1 - atk.timer / atk.windupTime : 1;
      const recP = phase === 'recovery' ? atk.timer / atk.recoveryTime : 0;
      if (atk.kind === 'jab') {
        if (phase === 'windup') {
          leftPos = [-0.28, 0.88, 0.16 - windP * 0.08];
          leftGlow = 0.55;
        } else if (phase === 'active') {
          leftPos = [-0.08, 0.92, 1.08];
          leftGlow = 0.85;
          leftColor = 0xfff8e8;
        } else {
          leftPos = [-0.26 + 0.16 * recP, 0.86 + 0.05 * recP, 0.34 + 0.65 * recP];
        }
      } else if (atk.kind === 'straight') {
        // Rear right hand: big coil + long extension + body twist
        if (phase === 'windup') {
          rightPos = [0.34, 0.84, -0.08 - windP * 0.14];
          rightGlow = 0.8 + windP * 0.6;
          rightColor = 0xff9f1c;
          v.bodyPivot.rotation.y = baseFacing - 0.32 * windP;
        } else if (phase === 'active') {
          rightPos = [0.06, 0.92, 1.32];
          rightGlow = 1.2;
          rightColor = 0xffd23f;
          v.bodyPivot.rotation.y = baseFacing + 0.36;
        } else {
          rightPos = [0.24 - 0.18 * recP, 0.82 + 0.08 * recP, 0.24 + 0.95 * recP];
          v.bodyPivot.rotation.y = baseFacing + 0.28 * recP;
        }
      } else if (atk.kind === 'hook') {
        // Wide arc from the hook's side (broadcast side → local glove side)
        const localSide = f.facing < 0 ? -atk.side : atk.side;
        const sx = localSide < 0 ? -1 : 1;
        let pos: [number, number, number];
        let glow = 0;
        let color = 0xff4fa3;
        if (phase === 'windup') {
          pos = [sx * (0.36 + windP * 0.26), 0.92, 0.18 - windP * 0.1];
          glow = 0.9 + windP * 0.6;
          v.bodyPivot.rotation.y = baseFacing + sx * 0.3 * windP;
        } else if (phase === 'active') {
          pos = [sx * 0.04, 0.96, 0.92];
          glow = 1.3;
          color = 0xffd23f;
          v.bodyPivot.rotation.y = baseFacing - sx * 0.42;
        } else {
          pos = [sx * (0.26 - 0.2 * recP), 0.86 + 0.08 * recP, 0.3 + 0.55 * recP];
          v.bodyPivot.rotation.y = baseFacing - sx * 0.3 * recP;
        }
        if (sx < 0) {
          leftPos = pos;
          leftGlow = glow;
          leftColor = color;
        } else {
          rightPos = pos;
          rightGlow = glow;
          rightColor = color;
        }
      } else {
        // Uppercut: dip low, then drive the throwing hand up through the chin (lead = local -x glove, rear = +x)
        const hx = atk.hand === 'lead' ? -1 : 1;
        let pos: [number, number, number];
        let glow = 0;
        let color = 0xc084fc;
        if (phase === 'windup') {
          pos = [hx * 0.22, 0.62 - windP * 0.12, 0.2];
          glow = 0.8 + windP * 0.7;
          v.bodyPivot.position.y -= 0.1 * windP;
        } else if (phase === 'active') {
          pos = [hx * 0.06, 1.18, 0.78];
          glow = 1.4;
          color = 0xffd23f;
        } else {
          pos = [hx * (0.24 - 0.18 * recP), 0.82 + 0.3 * recP, 0.24 + 0.5 * recP];
        }
        if (hx < 0) {
          leftPos = pos;
          leftGlow = glow;
          leftColor = color;
        } else {
          rightPos = pos;
          rightGlow = glow;
          rightColor = color;
        }
      }
    } else {
      // Idle boxing bounce; gloves droop when tired
      const sway = Math.sin(this.elapsed * 6.5) * 0.03;
      const droop = f.stamina < TIRED_STAMINA ? 0.12 : 0;
      leftPos = [-0.26, 0.86 + sway - droop, 0.34];
      rightPos = [0.24, 0.82 - sway - droop, 0.24];
    }

    // Body shots travel the same path, dipped toward the belly (lead hand = local -x glove).
    const atk = other.down ? null : f.attack;
    if (atk && atk.target === 'body' && atk.phase !== 'recovery' && !f.down && f.staggerTimer <= 0) {
      const drop = BODY_GLOVE_DROP * (atk.phase === 'active' ? 1 : 0.5);
      if (atk.hand === 'lead') leftPos = [leftPos[0], leftPos[1] - drop, leftPos[2]];
      else rightPos = [rightPos[0], rightPos[1] - drop, rightPos[2]];
    }

    // Haymaker charge: lean back, pull the loaded glove further back, and pulse its glow as the charge builds.
    if (atk && atk.phase === 'charge' && !f.down) {
      const built = 1 - atk.timer / HAYMAKER_MAX_CHARGE;
      const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * (14 + 18 * built));
      v.bodyPivot.rotation.x -= 0.12 + 0.1 * built;
      // Hot yellow-white so the charge reads on any glove color.
      const glow = 1.2 + built * 1.6 + pulse * 0.8;
      const pull = (p: [number, number, number]): [number, number, number] => [p[0] * 1.2, p[1] + 0.08, p[2] - 0.08 - 0.22 * built];
      if (atk.hand === 'lead') {
        leftPos = pull(leftPos);
        leftGlow = glow;
        leftColor = HAYMAKER_GLOW;
      } else {
        rightPos = pull(rightPos);
        rightGlow = glow;
        rightColor = HAYMAKER_GLOW;
      }
    } else if (atk && atk.charge > 0 && atk.phase === 'active') {
      if (atk.hand === 'lead') leftGlow += 0.8;
      else rightGlow += 0.8;
    }

    v.leftGlove.position.set(leftPos[0], leftPos[1], leftPos[2]);
    v.rightGlove.position.set(rightPos[0], rightPos[1], rightPos[2]);
    attachArmsToGloves(v);

    v.leftGloveMat.emissive.setHex(leftColor);
    v.leftGloveMat.emissiveIntensity = leftGlow;
    v.rightGloveMat.emissive.setHex(rightColor);
    v.rightGloveMat.emissiveIntensity = rightGlow;

    // Ground ring: hot pulse while a haymaker charges (visible even when the loaded glove is behind the body),
    // gold for parry / counter windows, red pulse when pinned on the ropes
    if (f.attack?.phase === 'charge' && !f.down) {
      const built = 1 - f.attack.timer / HAYMAKER_MAX_CHARGE;
      v.parryRingMat.color.setHex(HAYMAKER_RING);
      v.parryRingMat.opacity = 0.75 + 0.25 * Math.sin(this.elapsed * (14 + 18 * built));
      const scale = 0.9 + 0.5 * built;
      v.parryRing.scale.set(scale, scale, 1);
    } else if (f.parryTimer > 0) {
      v.parryRingMat.color.setHex(0xffd23f);
      v.parryRingMat.opacity = 0.85;
      const scale = 1.0 + (1 - f.parryTimer / PARRY_WINDOW) * 0.35;
      v.parryRing.scale.set(scale, scale, 1);
    } else if (f.counterTimer > 0) {
      v.parryRingMat.color.setHex(0xffd23f);
      v.parryRingMat.opacity = 0.45;
      v.parryRing.scale.set(1.15, 1.15, 1);
    } else if (f.onRopes && !f.down) {
      v.parryRingMat.color.setHex(0xe63946);
      v.parryRingMat.opacity = 0.3 + 0.2 * Math.sin(this.elapsed * 10);
      v.parryRing.scale.set(1.1, 1.1, 1);
    } else {
      v.parryRingMat.opacity = 0;
    }

    // Stagger / daze stars
    v.dizzyGroup.visible = (f.staggerTimer > 0 || f.dazeTimer > 0) && !f.down;
    if (v.dizzyGroup.visible) {
      v.dizzyGroup.rotation.y = this.elapsed * 5.2;
    }

    // Overhead HP & Stamina bars
    const hpRatio = Math.max(0.001, f.hp / f.maxHp);
    // While down, the lower bar shows get-up progress (player mashes / AI count) instead of stamina.
    const kd = state.knockdown;
    const getUp = f.down && kd && kd.who === f.id ? (f.id === 'player' ? kd.mashes / kd.required : kd.elapsed / kd.aiGetUpAt) : -1;
    // Stamina fills against the full 100, so max stamina lost to body shots shows as a bar that never refills.
    const stamRatio = Math.max(0.001, Math.min(1, getUp >= 0 ? getUp : f.stamina / MAX_STAMINA));
    v.stamBarMat.color.setHex(getUp >= 0 ? 0x4ade80 : f.stamina < TIRED_STAMINA ? 0xff9f1c : 0xffd23f);
    v.hpFill.scale.x = hpRatio;
    v.hpFill.position.x = -(1 - hpRatio) * 0.53;
    const ceilRatio = Math.max(0.001, f.hpCeiling / f.maxHp);
    v.ceilFill.scale.x = ceilRatio;
    v.ceilFill.position.x = -(1 - ceilRatio) * 0.53;
    v.stamFill.scale.x = stamRatio;
    v.stamFill.position.x = -(1 - stamRatio) * 0.53;
    if (f.id === 'player') {
      v.hpBarMat.color.setHex(hpRatio < 0.3 ? 0xe63946 : 0x2ec4b6);
    }
  }

  sync(state: StreetBoxingState, dt: number): void {
    this.elapsed += dt;

    // Rebuild opponent rig when a new gauntlet challenger enters the ring
    if (state.challengerIndex !== this.currentChallengerIdx) {
      this.currentChallengerIdx = state.challengerIndex;
      this.scene.remove(this.opponentVis.root);
      disposeObject(this.opponentVis.root);
      this.opponentVis = buildBoxerVisual(state.challenger.look, state.challenger.gloveColor, false);
      this.scene.add(this.opponentVis.root);
    }

    this.syncBoxer(this.playerVis, state.player, state, dt);
    this.syncBoxer(this.opponentVis, state.opponent, state, dt);
    this.scenery.update(dt, this.elapsed);
    this.particles.update(dt);
  }
}
