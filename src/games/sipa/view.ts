import * as THREE from 'three';
import type { Vec2 } from '../../core/types';
import { createStage } from '../../core/stage';
import { createAmbientMotes, updateBanderitas, type AmbientMotesHandle } from '../../entities/ambient';
import { CharacterRig, type CharacterLook } from '../../entities/character';
import { createLabelSprite } from '../../entities/label-sprite';
import { flatMaterial } from '../../entities/props';
import { DustTrail, Particles } from '../../entities/particles';
import { kickWindowOf, predictLanding, type Bounds, type KickTier, type Shuttle } from './shuttle';
import { buildBasketballCourt, buildFreestyleCourt, buildStreet, FESTIVE_COLORS } from './scenery';

interface SipaModel { root: THREE.Group; body: THREE.Group; tails: THREE.Group[]; }
interface KickAnim { active: boolean; t: number; duration: number; style: 'sweet' | 'good' | 'whiff'; foot: 0 | 1; }
export type SipaArena = 'court' | 'street' | 'basketball';

/** One character the view draws: id, look and an optional floating name label. */
export interface CastMember { id: string; look: CharacterLook; label?: string; }

/** What the view needs from any Sipa mode each frame. */
export interface SipaFrame {
  actors: ReadonlyArray<{ id: string; pos: Vec2; vel: Vec2; sprinting: boolean; benched?: boolean }>;
  sipa: Readonly<Shuttle & { sweetShot: boolean }>;
  wind: Readonly<Vec2>;
  bounds: Readonly<Bounds>;
}

interface ActorView { rig: CharacterRig; kick: KickAnim; dust: DustTrail; }
interface ShockwaveRing {
  mesh: THREE.Mesh; active: boolean; t: number; duration: number;
  startScale: number; endScale: number; baseOpacity: number;
}

function flatRing(inner: number, outer: number, color: number, opacity: number, segs = 28): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(inner, outer, segs),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  return m;
}

/** Authentic Filipino sipa: lead washer (tingga) + colorful fluttering plastic/straw tails. */
export function createSipaModel(): SipaModel {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const washer = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.17, 0.048, 14),
    flatMaterial(0xc4d0dc, { metalness: 0.72, roughness: 0.25 }),
  );
  washer.castShadow = true;
  const hole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.052, 0.052, 0.054, 10),
    flatMaterial(0x3a4048, { roughness: 0.9 }),
  );
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.085, 0.08, 10),
    flatMaterial(0xffbe0b, { roughness: 0.48 }),
  );
  collar.position.y = 0.055;
  collar.castShadow = true;
  body.add(washer, hole, collar);

  const tails: THREE.Group[] = [];
  for (let i = 0; i < FESTIVE_COLORS.length; i++) {
    const angle = (i / FESTIVE_COLORS.length) * Math.PI * 2;
    const pivot = new THREE.Group();
    pivot.position.set(Math.cos(angle) * 0.04, 0.08, Math.sin(angle) * 0.04);
    pivot.rotation.y = -angle;
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(0.058, 0.44, 0.015),
      flatMaterial(FESTIVE_COLORS[i], { roughness: 0.5 }),
    );
    strip.position.set(0.07, 0.21, 0);
    strip.rotation.z = -0.34;
    strip.castShadow = true;
    pivot.add(strip);
    body.add(pivot);
    tails.push(pivot);
  }
  return { root, body, tails };
}

function createKickAnim(): KickAnim {
  return { active: false, t: 0, duration: 0.26, style: 'good', foot: 0 };
}

/** Layered sipa kick pose (inside-foot flick, torso counter-lean, athletic hop, Swak spin). */
function applyKickOverlay(rig: CharacterRig, anim: KickAnim, dt: number): void {
  if (!anim.active) return;
  anim.t += dt;
  if (anim.t >= anim.duration) {
    anim.active = false;
    return;
  }

  const u = anim.t / anim.duration;
  const kickArc = u < 0.32
    ? Math.sin((u / 0.32) * (Math.PI / 2))
    : Math.cos(((u - 0.32) / 0.68) * (Math.PI / 2));
  const hopArc = Math.sin(u * Math.PI);

  const bodyRoot = rig.group.children[0];
  const spinPivot = bodyRoot?.children[0];
  const rigRoot = spinPivot?.children[0];
  const rightLeg = rigRoot?.children[0];
  const leftLeg = rigRoot?.children[1];
  const torso = rigRoot?.children[2];

  const kickingLeg = anim.foot === 0 ? rightLeg : leftLeg;
  const plantLeg = anim.foot === 0 ? leftLeg : rightLeg;
  const legSide = anim.foot === 0 ? -1 : 1;
  const isSweet = anim.style === 'sweet';
  const isWhiff = anim.style === 'whiff';

  if (bodyRoot) bodyRoot.position.y += hopArc * (isSweet ? 0.28 : isWhiff ? 0.06 : 0.14);
  if (kickingLeg) {
    kickingLeg.rotation.x -= (isSweet ? 1.42 : isWhiff ? 0.72 : 1.18) * kickArc;
    kickingLeg.rotation.z += legSide * (isSweet ? 0.56 : isWhiff ? 0.25 : 0.44) * kickArc;
  }
  if (plantLeg) plantLeg.rotation.x += (isWhiff ? 0.12 : 0.22) * kickArc;
  if (torso) {
    torso.rotation.x -= (isSweet ? 0.28 : isWhiff ? 0.14 : 0.2) * kickArc;
    torso.rotation.z -= legSide * (isSweet ? 0.24 : isWhiff ? 0.14 : 0.2) * kickArc;
  }
  if (spinPivot && isSweet) spinPivot.rotation.y += legSide * Math.PI * 2 * (1 - (1 - u) * (1 - u));
}

export class SipaView {
  readonly scene: THREE.Scene;
  /** Tall neighborhood props that OcclusionCutout can see through. */
  readonly props: THREE.Object3D[] = [];
  private readonly actorViews = new Map<string, ActorView>();
  private readonly banderitas: THREE.Group[];
  private readonly motes: AmbientMotesHandle;
  private readonly turnRing: THREE.Mesh;
  private turnId: string | null = null;
  private readonly aimArrow: THREE.Mesh;
  private aimId: string | null = null;
  private readonly sipaModel: SipaModel;
  private readonly groundShadow: THREE.Mesh;
  private readonly dropLine: THREE.Mesh;
  private readonly targetGroup: THREE.Group;
  private readonly outerRing: THREE.Mesh;
  private readonly innerRing: THREE.Mesh;
  private readonly centerDot: THREE.Mesh;
  private readonly shockwaves: ShockwaveRing[] = [];
  private shockwaveCursor = 0;
  private readonly particles = new Particles();

  private spinRate = 3.2;
  private spinAngle = 0;
  private animTime = 0;
  private sipaTiltX = 0;
  private sipaTiltZ = 0;
  private sipaSquash = 0;
  private tailFlare = 0;
  private trailTimer = 0;
  private dropHop = 0;
  private dropHopV = 0;
  private dropTumble = 0;

  constructor(arena: SipaArena, cast: ReadonlyArray<CastMember>) {
    this.scene = createStage({
      size: arena === 'court' ? 12 : 15,
      groundColor: arena === 'street' ? 0xa39789 : 0xbca88e,
      mood: 'golden-hour',
      groundTexture: arena === 'street' ? 'asphalt' : 'concrete',
      groundRepeat: arena === 'court' ? 28 : 36,
      fog: true,
    });
    const build = arena === 'street' ? buildStreet : arena === 'basketball' ? buildBasketballCourt : buildFreestyleCourt;
    const scenery = build(this.scene);
    this.props.push(...scenery.props);
    this.banderitas = scenery.banderitas;

    // Warm drifting golden-hour dust motes.
    this.motes = createAmbientMotes(arena === 'court' ? 12 : 16, 'dust', 46);
    this.scene.add(this.motes.group);

    for (const member of cast) {
      const rig = new CharacterRig(member.look);
      if (member.label) {
        const label = createLabelSprite(member.label, { height: 0.42 });
        label.position.y = 2.25;
        rig.group.add(label);
      }
      this.scene.add(rig.group);
      this.actorViews.set(member.id, { rig, kick: createKickAnim(), dust: new DustTrail(this.particles) });
    }

    this.turnRing = flatRing(0.55, 0.72, 0xffd23f, 0.88, 32);
    this.turnRing.visible = false;
    this.aimArrow = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.42, 4), new THREE.MeshBasicMaterial({ color: 0x2ee66b }));
    this.aimArrow.rotation.x = Math.PI;
    this.aimArrow.visible = false;
    this.scene.add(this.turnRing, this.aimArrow);

    this.sipaModel = createSipaModel();
    this.scene.add(this.sipaModel.root);

    // High-contrast ground shadow directly under the sipa for readability against textured courts.
    this.groundShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.36, 24),
      new THREE.MeshBasicMaterial({ color: 0x14100c, transparent: true, opacity: 0.54, depthWrite: false }),
    );
    this.groundShadow.rotation.x = -Math.PI / 2;
    this.groundShadow.position.y = 0.02;

    // Vertical height tether so isometric altitude stays crystal-clear.
    this.dropLine = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, 1, 6),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.34, depthWrite: false }),
    );
    this.scene.add(this.groundShadow, this.dropLine);

    // Shrinking, color-coded landing target ring on the ground.
    this.targetGroup = new THREE.Group();
    this.targetGroup.position.y = 0.028;
    this.outerRing = flatRing(0.45, 0.58, 0xffffff, 0.82, 32);
    this.innerRing = flatRing(0.27, 0.36, 0xffffff, 0.94, 28);
    this.centerDot = new THREE.Mesh(
      new THREE.CircleGeometry(0.1, 16),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false }),
    );
    this.centerDot.rotation.x = -Math.PI / 2;
    this.targetGroup.add(this.outerRing, this.innerRing, this.centerDot);
    this.scene.add(this.targetGroup, this.particles.object);

    // Pooled expanding kick shockwave rings.
    for (let i = 0; i < 6; i++) {
      const mesh = flatRing(0.32, 0.44, 0xffd23f, 0, 28);
      mesh.visible = false;
      this.scene.add(mesh);
      this.shockwaves.push({ mesh, active: false, t: 0, duration: 0.3, startScale: 0.4, endScale: 2.2, baseOpacity: 0.9 });
    }
  }

  private spawnShockwave(pos: Vec2, y: number, color: number, endScale: number, duration: number, opacity = 0.9): void {
    const sw = this.shockwaves[this.shockwaveCursor];
    this.shockwaveCursor = (this.shockwaveCursor + 1) % this.shockwaves.length;
    sw.active = true;
    sw.t = 0;
    sw.duration = duration;
    sw.startScale = 0.35;
    sw.endScale = endScale;
    sw.baseOpacity = opacity;
    sw.mesh.position.set(pos.x, Math.max(0.08, y), pos.z);
    sw.mesh.scale.setScalar(sw.startScale);
    const mat = sw.mesh.material as THREE.MeshBasicMaterial;
    mat.color.setHex(color);
    mat.opacity = opacity;
    sw.mesh.visible = true;
  }

  private startKickAnim(by: string, style: 'sweet' | 'good' | 'whiff'): void {
    const anim = this.actorViews.get(by)?.kick;
    if (!anim) return;
    anim.active = true;
    anim.t = 0;
    anim.style = style;
    anim.duration = style === 'sweet' ? 0.36 : style === 'good' ? 0.26 : 0.2;
    anim.foot = anim.foot === 0 ? 1 : 0;
  }

  onKick(by: string, tier: KickTier, pos: Vec2, y = 0.55): void {
    this.startKickAnim(by, tier);
    this.actorViews.get(by)?.rig.squash();
    this.dropHop = 0;
    this.dropHopV = 0;
    this.dropTumble = 0;

    if (tier === 'sweet') {
      this.spinRate = 24;
      this.sipaSquash = 1.0;
      this.tailFlare = 1.0;
      this.spawnShockwave(pos, y, 0xffd23f, 2.8, 0.34, 0.95);
      this.spawnShockwave(pos, y + 0.06, 0x2ee66b, 2.0, 0.26, 0.85);
      this.particles.burst(pos, { count: 20, color: 0xffd23f, speed: 3.2, up: 4.0, life: 0.55, size: 0.12, y });
      this.particles.burst(pos, { count: 10, color: 0x2ee66b, speed: 2.2, up: 3.0, life: 0.45, size: 0.1, y: y + 0.05 });
    } else {
      this.spinRate = 11;
      this.sipaSquash = 0.6;
      this.tailFlare = 0.65;
      this.spawnShockwave(pos, y, 0xfff3d6, 1.9, 0.24, 0.78);
      this.particles.burst(pos, { count: 10, color: 0xf7f4ea, speed: 1.9, up: 2.3, life: 0.4, size: 0.09, y });
    }
  }

  onWhiff(by: string): void { this.startKickAnim(by, 'whiff'); }

  onDrop(id: string, pos: Vec2): void {
    this.actorViews.get(id)?.rig.recoil();
    this.spinRate = 1.2;
    this.sipaSquash = 0.45;
    this.tailFlare = 0.5;
    this.dropHop = 0.04;
    this.dropHopV = 2.6;
    this.dropTumble = 0;
    this.spawnShockwave(pos, 0.04, 0xd9c49a, 1.7, 0.28, 0.65);
    this.particles.burst(pos, { count: 14, color: 0xd9c49a, speed: 2.2, up: 1.6, life: 0.55, size: 0.11, y: 0.08 });
  }

  /** Celebration burst over a player (in their color). */
  onPoint(id: string, color: number): void {
    const rig = this.actorViews.get(id)?.rig;
    rig?.celebrate();
    if (rig) {
      const p = rig.group.position;
      this.particles.burst({ x: p.x, z: p.z }, { count: 16, color, speed: 2.8, up: 4.2, life: 0.65, size: 0.12, y: 1.0 });
    }
  }

  /** Shows the turn ring under this player (null hides it). */
  setTurn(id: string | null): void { this.turnId = id; }

  /** Shows the pass-target arrow over this player (null hides it). */
  setAimTarget(id: string | null): void { this.aimId = id; }

  sync(s: SipaFrame, dt: number): void {
    this.animTime += dt;
    this.spinRate = Math.max(2.6, this.spinRate - dt * 11);
    this.spinAngle += this.spinRate * dt;
    this.sipaSquash = Math.max(0, this.sipaSquash - dt * 6.5);
    this.tailFlare = Math.max(0, this.tailFlare - dt * 4.8);

    // Character rigs + kick animation overlays.
    for (const a of s.actors) {
      const v = this.actorViews.get(a.id);
      if (!v) continue;
      v.rig.setSprinting(a.sprinting);
      const benched = a.benched === true;
      const moving = Math.hypot(a.vel.x, a.vel.z) > 0.25;
      const face = benched ? Math.PI / 2 : Math.atan2(s.sipa.pos.x - a.pos.x, s.sipa.pos.z - a.pos.z);
      v.rig.setCrouch(benched && !moving, dt);
      v.rig.place(a.pos, dt, v.kick.active || !moving ? face : undefined);
      applyKickOverlay(v.rig, v.kick, dt);
      v.dust.update(a.pos, dt);
    }
    this.syncMarkers(s);

    // Sipa shuttle aerodynamic orientation, squash-and-stretch, drop bounce, and tail flutter.
    const { sipa } = s;
    let renderY = Math.max(0.04, sipa.y);
    let targetTiltX = 0;
    let targetTiltZ = 0;

    if (sipa.state === 'air') {
      const horizSpeed = Math.hypot(sipa.vel.x, sipa.vel.z);
      const apexBlend = Math.max(-1, Math.min(1, sipa.vy / 4.2));
      const travelFactor = 0.085 * (1 - 0.35 * apexBlend);
      const apexWobble = (1 - Math.abs(apexBlend)) * 0.22;
      targetTiltX = Math.max(-0.72, Math.min(0.72, sipa.vel.z * travelFactor + Math.sin(this.animTime * 9) * apexWobble));
      targetTiltZ = Math.max(-0.72, Math.min(0.72, -sipa.vel.x * travelFactor + Math.cos(this.animTime * 9) * apexWobble));

      if (sipa.sweetShot || horizSpeed > 3.6) {
        this.trailTimer -= dt;
        if (this.trailTimer <= 0) {
          this.trailTimer = sipa.sweetShot ? 0.032 : 0.055;
          this.particles.burst(sipa.pos, {
            count: 1,
            color: sipa.sweetShot ? 0xffd23f : 0xf7f4ea,
            speed: 0.35,
            up: 0.3,
            life: 0.26,
            size: sipa.sweetShot ? 0.085 : 0.065,
            y: renderY + 0.14,
            gravity: 1.5,
          });
        }
      }
    } else if (sipa.state === 'dropped') {
      if (this.dropHop > 0 || this.dropHopV > 0) {
        this.dropHopV -= 14 * dt;
        this.dropHop += this.dropHopV * dt;
        if (this.dropHop <= 0) {
          this.dropHop = 0;
          this.dropHopV = Math.abs(this.dropHopV) > 0.8 ? -this.dropHopV * 0.38 : 0;
        }
      }
      this.dropTumble = Math.min(1.18, this.dropTumble + dt * 4.5);
      renderY = 0.06 + this.dropHop;
      targetTiltX = this.dropTumble;
      targetTiltZ = 0.25;
    } else {
      this.dropHop = 0;
      this.dropHopV = 0;
      this.dropTumble = 0;
      targetTiltX = Math.sin(this.animTime * 4.5) * 0.12;
      targetTiltZ = Math.cos(this.animTime * 4.5) * 0.12;
    }

    const damp = Math.min(1, dt * 12);
    this.sipaTiltX += (targetTiltX - this.sipaTiltX) * damp;
    this.sipaTiltZ += (targetTiltZ - this.sipaTiltZ) * damp;

    this.sipaModel.root.position.set(sipa.pos.x, renderY, sipa.pos.z);
    this.sipaModel.root.rotation.set(this.sipaTiltX, 0, this.sipaTiltZ);
    this.sipaModel.body.rotation.y = this.spinAngle;
    const stretch = this.sipaSquash;
    this.sipaModel.body.scale.set(1 - stretch * 0.22, 1 + stretch * 0.38, 1 - stretch * 0.22);

    const speed3D = Math.hypot(sipa.vel.x, sipa.vy, sipa.vel.z);
    const windMag = Math.hypot(s.wind.x, s.wind.z);
    const flutterAmp = sipa.state === 'air'
      ? 0.18 + Math.min(0.42, speed3D * 0.045 + windMag * 0.12)
      : sipa.state === 'dropped' ? 0.03 : 0.09;
    const flutterSpeed = sipa.sweetShot ? 26 : 14 + windMag * 4;
    const baseFlare = sipa.state === 'dropped'
      ? -0.32
      : -0.45 * this.tailFlare + (sipa.state === 'air' && sipa.vy > 1.5 ? 0.16 : -0.06);

    for (let i = 0; i < this.sipaModel.tails.length; i++) {
      const wave = Math.sin(this.animTime * flutterSpeed + i * 0.95) * flutterAmp;
      const windPush = Math.cos(this.animTime * 7 + i * 1.4) * windMag * 0.14;
      this.sipaModel.tails[i].rotation.z = baseFlare + wave + windPush;
    }

    // Update expanding shockwave rings.
    for (const sw of this.shockwaves) {
      if (!sw.active) continue;
      sw.t += dt;
      if (sw.t >= sw.duration) {
        sw.active = false;
        sw.mesh.visible = false;
        continue;
      }
      const p = sw.t / sw.duration;
      sw.mesh.scale.setScalar(sw.startScale + (sw.endScale - sw.startScale) * (1 - (1 - p) * (1 - p)));
      (sw.mesh.material as THREE.MeshBasicMaterial).opacity = sw.baseOpacity * (1 - p);
    }

    // Ground shadow directly beneath the sipa.
    this.groundShadow.position.set(sipa.pos.x, 0.02, sipa.pos.z);
    const heightFactor = Math.max(0.38, 1 - renderY * 0.15);
    this.groundShadow.scale.setScalar(heightFactor);
    (this.groundShadow.material as THREE.MeshBasicMaterial).opacity = 0.54 * heightFactor;

    // Vertical drop-guide tether.
    const showLine = sipa.state === 'air' && sipa.y > 0.15;
    this.dropLine.visible = showLine;
    if (showLine) {
      this.dropLine.position.set(sipa.pos.x, sipa.y * 0.5, sipa.pos.z);
      this.dropLine.scale.set(1, sipa.y, 1);
    }

    // Color-coded shrinking landing target ring.
    const showTarget = sipa.state === 'air' || sipa.state === 'serve';
    this.targetGroup.visible = showTarget;
    if (showTarget) {
      const landing = predictLanding(sipa, s.wind, s.bounds);
      this.targetGroup.position.set(landing.pos.x, 0.028, landing.pos.z);
      const shrink = sipa.state === 'serve'
        ? 1.0 + Math.sin(this.animTime * 8) * 0.08
        : 0.62 + Math.min(1.5, landing.time * 1.15);
      this.outerRing.scale.setScalar(shrink);

      const win = kickWindowOf(sipa);
      const color = win === 'sweet' ? 0x2ee66b : win === 'good' ? 0xffd23f : sipa.state === 'serve' ? 0x7bdff2 : 0xffffff;
      const opacity = win === 'sweet' ? 1.0 : win === 'good' ? 0.95 : sipa.state === 'serve' ? 0.88 : 0.78;
      const innerScale = win === 'sweet' ? 1.12 + Math.sin(this.animTime * 26) * 0.08 : win === 'good' ? 1.04 : 1.0;
      this.innerRing.scale.setScalar(innerScale);
      for (const ring of [this.outerRing, this.innerRing]) {
        const mat = ring.material as THREE.MeshBasicMaterial;
        mat.color.setHex(color);
        mat.opacity = opacity;
      }
      (this.centerDot.material as THREE.MeshBasicMaterial).color.setHex(color);
    }

    for (const b of this.banderitas) updateBanderitas(b, this.animTime);
    this.motes.update(dt);
    this.particles.update(dt);
  }

  private syncMarkers(s: SipaFrame): void {
    const turn = this.turnId ? s.actors.find((a) => a.id === this.turnId) : undefined;
    this.turnRing.visible = turn !== undefined;
    if (turn) {
      this.turnRing.position.set(turn.pos.x, 0.032, turn.pos.z);
      this.turnRing.scale.setScalar(1 + Math.sin(this.animTime * 6) * 0.08);
    }
    const aim = this.aimId ? s.actors.find((a) => a.id === this.aimId) : undefined;
    this.aimArrow.visible = aim !== undefined;
    if (aim) this.aimArrow.position.set(aim.pos.x, 2.85 + Math.sin(this.animTime * 7) * 0.1, aim.pos.z);
  }
}
