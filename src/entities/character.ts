import * as THREE from 'three';
import type { Vec2 } from '../core/types';
import { distance } from '../core/vec2';

export type HairStyle = 'spiky' | 'parted' | 'bob';
export type CharacterAccessory = 'cap' | 'headband';
export type Expression = 'happy' | 'focused' | 'surprised' | 'joy' | 'closed' | 'strain';

export interface CharacterLook {
  shirt: number;
  shorts?: number;
  skin?: number;
  hair?: number;
  /** Signature accessory (e.g. 'cap' for the player). */
  accessory?: CharacterAccessory;
  /** Accent color for the accessory and tsinelas straps. */
  accent?: number;
  /** Hair silhouette variation so neighborhood kids feel distinct. */
  hairStyle?: HairStyle;
}

type ActionKind = 'roll' | 'dodgeSlide' | 'throw' | 'pickup' | 'lunge' | 'startle' | 'celebrate' | 'recoil';

interface ActiveAction {
  kind: ActionKind;
  t: number;
  duration: number;
  dirX: number;
  dirZ: number;
  sweet: boolean;
}

/** Smooth satin toy-like material inspired by Echoes of Wisdom / Link's Awakening. */
function toyMaterial(color: number, roughness = 0.42, extra: THREE.MeshStandardMaterialParameters = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness: 0.02,
    flatShading: false,
    ...extra,
  });
}

function makeMesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  castShadow = true,
  receiveShadow = true,
): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.castShadow = castShadow;
  m.receiveShadow = receiveShadow;
  return m;
}

function addAt<T extends THREE.Object3D>(parent: THREE.Object3D, child: T, x: number, y: number, z: number): T {
  child.position.set(x, y, z);
  parent.add(child);
  return child;
}

function buildLeg(skinMat: THREE.Material, soleMat: THREE.Material, strapMat: THREE.Material, x: number): THREE.Group {
  const pivot = new THREE.Group();
  pivot.position.set(x, 0.27, 0);

  // Stubby rounded leg.
  const leg = makeMesh(new THREE.CapsuleGeometry(0.068, 0.11, 6, 12), skinMat);
  addAt(pivot, leg, 0, -0.12, 0);

  // Oversized chibi foot for clear top-down grounding.
  const foot = makeMesh(new THREE.SphereGeometry(0.08, 12, 8), skinMat);
  foot.scale.set(1.0, 0.62, 1.32);
  addAt(pivot, foot, 0, -0.215, 0.035);

  // Tsinelas (Filipino rubber slipper): flat foam sole + V-strap.
  const sole = makeMesh(new THREE.CylinderGeometry(0.095, 0.098, 0.036, 14), soleMat);
  sole.scale.set(0.95, 1, 1.48);
  addAt(pivot, sole, 0, -0.252, 0.04);

  for (const side of [-1, 1]) {
    const strap = makeMesh(new THREE.CapsuleGeometry(0.015, 0.085, 4, 8), strapMat, false, false);
    strap.position.set(side * 0.036, -0.205, 0.055);
    strap.rotation.set(Math.PI * 0.36, 0, side * 0.38);
    pivot.add(strap);
  }

  return pivot;
}

interface ArmParts {
  /** Default short forearm + mitten hand, hidden while the arm is stretched to a target. */
  rest: THREE.Object3D[];
  /** Unit-length forearm (spans y 0..-1) stretched toward a reach target. */
  stretch: THREE.Mesh;
}

function buildArm(skinMat: THREE.Material, shirtMat: THREE.Material, side: -1 | 1): { pivot: THREE.Group; parts: ArmParts } {
  const pivot = new THREE.Group();
  pivot.position.set(side * 0.25, 0.65, 0);
  pivot.rotation.z = side * 0.24;

  // Short t-shirt sleeve cap at the shoulder.
  const sleeve = makeMesh(new THREE.CylinderGeometry(0.075, 0.092, 0.125, 14), shirtMat);
  addAt(pivot, sleeve, 0, -0.04, 0);
  const shoulder = makeMesh(new THREE.SphereGeometry(0.078, 12, 10), shirtMat);
  addAt(pivot, shoulder, 0, 0.015, 0);

  // Stubby rounded arm + mitten hand.
  const arm = makeMesh(new THREE.CapsuleGeometry(0.058, 0.12, 6, 12), skinMat);
  addAt(pivot, arm, 0, -0.15, 0);

  const hand = makeMesh(new THREE.SphereGeometry(0.068, 12, 10), skinMat);
  hand.scale.set(1, 0.92, 1.05);
  addAt(pivot, hand, 0, -0.255, 0.01);

  const stretchGeo = new THREE.CylinderGeometry(0.058, 0.058, 1, 12);
  stretchGeo.translate(0, -0.5, 0);
  const stretch = makeMesh(stretchGeo, skinMat);
  stretch.visible = false;
  pivot.add(stretch);

  return { pivot, parts: { rest: [arm, hand], stretch } };
}

function buildHair(hairMat: THREE.Material, style: HairStyle, hasCap: boolean): THREE.Group {
  const hairGroup = new THREE.Group();

  // Smooth sculpted hair dome tilted back so the forehead & expressive face stay open
  // from the 45° top-down isometric camera.
  const dome = makeMesh(new THREE.SphereGeometry(0.412, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.48), hairMat);
  dome.scale.set(1.06, 0.98, 1.03);
  dome.rotation.x = -0.34;
  addAt(hairGroup, dome, 0, 0.42, -0.02);

  // Chunky back hair cushion so the silhouette looks full from behind.
  const back = makeMesh(new THREE.SphereGeometry(0.36, 16, 12), hairMat);
  back.scale.set(1.1, 0.88, 0.72);
  addAt(hairGroup, back, 0, 0.34, -0.21);

  // Sideburns framing the ears.
  for (const side of [-1, 1]) {
    const sideburn = makeMesh(new THREE.CapsuleGeometry(0.048, 0.1, 6, 10), hairMat);
    sideburn.rotation.z = side * 0.14;
    sideburn.rotation.x = 0.08;
    addAt(hairGroup, sideburn, side * 0.375, 0.43, 0.07);
  }

  // Sculpted toy-like bangs tucked cleanly along the upper hairline.
  if (style === 'bob') {
    for (let i = -2; i <= 2; i++) {
      const tuft = makeMesh(new THREE.SphereGeometry(0.095, 12, 10), hairMat);
      tuft.scale.set(1.15, 0.88, 0.65);
      const angle = i * 0.28;
      addAt(hairGroup, tuft, Math.sin(angle) * 0.31, 0.61 - Math.abs(i) * 0.02, Math.cos(angle) * 0.3);
    }
    for (const side of [-1, 1]) {
      const curl = makeMesh(new THREE.SphereGeometry(0.145, 12, 10), hairMat);
      curl.scale.set(0.85, 1.15, 1.0);
      addAt(hairGroup, curl, side * 0.35, 0.27, -0.08);
    }
  } else if (style === 'parted') {
    const bangs: [number, number, number, number, number][] = [
      [-0.21, 0.59, 0.28, 0.45, 0.95],
      [-0.08, 0.62, 0.31, 0.25, 1.05],
      [0.14, 0.61, 0.3, -0.32, 1.05],
      [0.25, 0.57, 0.24, -0.48, 0.9],
    ];
    for (const [x, y, z, rz, s] of bangs) {
      const lock = makeMesh(new THREE.SphereGeometry(0.085 * s, 12, 10), hairMat);
      lock.scale.set(0.95, 1.3, 0.62);
      lock.rotation.set(0.35, 0, rz);
      addAt(hairGroup, lock, x, y, z);
    }
  } else {
    // 'spiky': playful sweeping toy-molded bangs peeking cleanly under the cap or hairline.
    const tufts: [number, number, number, number, number][] = [
      [-0.22, 0.58, 0.27, 0.42, 0.9],
      [-0.08, 0.61, 0.31, 0.16, 1.0],
      [0.08, 0.61, 0.31, -0.16, 1.0],
      [0.22, 0.58, 0.27, -0.42, 0.9],
    ];
    for (const [x, y, z, rz, s] of tufts) {
      const lock = makeMesh(new THREE.SphereGeometry(0.078 * s, 12, 10), hairMat);
      lock.scale.set(0.92, 1.25, 0.62);
      lock.rotation.set(0.32, 0, rz);
      addAt(hairGroup, lock, x, y, z);
    }
    if (!hasCap) {
      const cowlick = makeMesh(new THREE.ConeGeometry(0.072, 0.19, 10), hairMat);
      cowlick.rotation.set(-0.25, 0, -0.35);
      addAt(hairGroup, cowlick, 0.06, 0.84, 0.02);
    }
  }

  return hairGroup;
}

function buildCap(accent: number): THREE.Group {
  const cap = new THREE.Group();
  const capMat = toyMaterial(accent, 0.44);
  const trimMat = toyMaterial(0xfff7e6, 0.48);

  // Backwards baseball cap: tilted slightly back so the forehead, bangs, and eyes
  // stay bright and unobstructed from the 45° isometric camera.
  const crown = makeMesh(new THREE.SphereGeometry(0.432, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.42), capMat);
  crown.scale.set(1.06, 0.9, 1.05);
  crown.rotation.x = -0.24;
  addAt(cap, crown, 0, 0.47, -0.025);

  // Cream/white headband trim cleanly hugging the cap edge.
  const band = makeMesh(new THREE.TorusGeometry(0.415, 0.025, 8, 28), trimMat);
  band.rotation.x = Math.PI / 2 - 0.24;
  band.scale.set(1.04, 1.02, 1);
  addAt(cap, band, 0, 0.6, -0.045);

  // Top button.
  const button = makeMesh(new THREE.SphereGeometry(0.042, 10, 8), trimMat);
  addAt(cap, button, 0, 0.855, -0.11);

  // Backwards visor brim trailing behind the head (strong silhouette cue!).
  const brim = makeMesh(new THREE.CylinderGeometry(0.26, 0.28, 0.036, 18), capMat);
  brim.scale.set(1.04, 1, 1.22);
  brim.rotation.x = 0.08;
  addAt(cap, brim, 0, 0.56, -0.43);

  return cap;
}

function buildHeadband(accent: number): THREE.Group {
  const bandGroup = new THREE.Group();
  const mat = toyMaterial(accent, 0.48);

  // Hugs the upper hair dome cleanly (sphere radius narrows above y = 0.42).
  const ring = makeMesh(new THREE.TorusGeometry(0.382, 0.032, 8, 28), mat);
  ring.rotation.x = Math.PI / 2 - 0.24;
  ring.scale.set(1.05, 1.03, 1);
  addAt(bandGroup, ring, 0, 0.56, -0.025);

  // Two trailing knot tails at the back.
  for (const side of [-1, 1]) {
    const tail = makeMesh(new THREE.CapsuleGeometry(0.024, 0.15, 4, 8), mat);
    tail.position.set(side * 0.075, 0.46, -0.41);
    tail.rotation.set(-0.55, 0, side * 0.35);
    bandGroup.add(tail);
  }

  return bandGroup;
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

const SPIN_CENTER_Y = 0.65;

/**
 * Toy-chibi Filipino street kid built from smooth primitives (~2 heads tall,
 * inspired by Echoes of Wisdom / Link's Awakening). Faces +z and animates
 * a bouncy chibi walk/sprint cycle, crouch, carrying, guard stance, counting,
 * and one-shot action clips (roll, dodge slide, throw, pickup, lunge, startle, celebrate, recoil).
 */
const _reachTmp = new THREE.Vector3();
const _down = new THREE.Vector3(0, -1, 0);

export class CharacterRig {
  readonly group = new THREE.Group();
  /** Attach point on the character's right hand (e.g. held tsinelas in Tumbang Preso). */
  readonly rightHandSlot = new THREE.Group();
  /** Attach point centered between raised hands (e.g. carried tin can in Tumbang Preso). */
  readonly carryAnchor = new THREE.Object3D();

  private readonly bodyRoot = new THREE.Group();
  private readonly spinPivot = new THREE.Group();
  private readonly rigRoot = new THREE.Group();
  private readonly torsoGroup = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly legs: THREE.Group[];
  private readonly arms: THREE.Group[];
  private readonly armParts: ArmParts[];
  private readonly eyeMeshes: THREE.Mesh[] = [];
  private readonly shineMeshes: THREE.Mesh[] = [];
  private readonly browMeshes: THREE.Mesh[] = [];
  private readonly smileMesh: THREE.Mesh;
  private readonly openMouthMesh: THREE.Mesh;

  private last: Vec2 | null = null;
  private heading = 0;
  private phase = 0;
  private idleTime = Math.random() * Math.PI * 2;
  private blinkCooldown = 1.5 + Math.random() * 2.5;
  private blinkT = 0;
  private moveBlend = 0;
  private squashT = 0;
  private crouchT = 0;
  private sprintT = 0;
  private carryT = 0;
  private guardT = 0;
  private countT = 0;
  private chargeTarget = 0;
  private chargeT = 0;
  private chargeSweet = false;
  private sprinting = false;
  private carrying = false;
  private guarding = false;
  private counting = false;
  private ghost = false;
  private expressionOverride: Expression | null = null;
  private action: ActiveAction | null = null;

  constructor(look: CharacterLook) {
    const skin = look.skin ?? 0xd19868;
    const shorts = look.shorts ?? 0x2d3a5a;
    const hair = look.hair ?? 0x1e1612;
    const accent = look.accent ?? 0xe84a3c;
    const hairStyle = look.hairStyle ?? 'spiky';

    const skinMat = toyMaterial(skin, 0.4);
    const shirtMat = toyMaterial(look.shirt, 0.52);
    const collarMat = toyMaterial(0xfff7e6, 0.54);
    const shortsMat = toyMaterial(shorts, 0.56);
    const hairMat = toyMaterial(hair, 0.36);
    const soleMat = toyMaterial(0xf5f1e6, 0.58);
    const strapMat = toyMaterial(look.accessory ? accent : look.shirt, 0.45);
    const eyeMat = toyMaterial(0x181311, 0.14);
    const eyeShineMat = toyMaterial(0xffffff, 0.15, { emissive: 0xffffff, emissiveIntensity: 0.35 });
    const blushMat = toyMaterial(0xe88476, 0.55);

    // Hierarchy: group -> bodyRoot -> spinPivot (at center of mass) -> rigRoot (offset down) -> legs & torsoGroup.
    this.group.add(this.bodyRoot);
    this.spinPivot.position.y = SPIN_CENTER_Y;
    this.rigRoot.position.y = -SPIN_CENTER_Y;
    this.bodyRoot.add(this.spinPivot);
    this.spinPivot.add(this.rigRoot);

    // Legs with tsinelas.
    this.legs = [
      buildLeg(skinMat, soleMat, strapMat, -0.105),
      buildLeg(skinMat, soleMat, strapMat, 0.105),
    ];
    this.rigRoot.add(...this.legs);

    // Torso group (shorts, cuffs, t-shirt, collar, arms, head) pivots from the waist for lively motion.
    this.rigRoot.add(this.torsoGroup);

    // Shorts waist + two leg cuffs.
    const shortsBody = makeMesh(new THREE.CylinderGeometry(0.22, 0.24, 0.18, 18), shortsMat);
    addAt(this.torsoGroup, shortsBody, 0, 0.34, 0);
    for (const side of [-1, 1]) {
      const cuff = makeMesh(new THREE.CylinderGeometry(0.098, 0.106, 0.11, 14), shortsMat);
      addAt(this.torsoGroup, cuff, side * 0.105, 0.24, 0);
    }

    // T-shirt torso (soft tapered cylinder + rounded upper chest).
    const shirtBody = makeMesh(new THREE.CylinderGeometry(0.195, 0.235, 0.32, 18), shirtMat);
    addAt(this.torsoGroup, shirtBody, 0, 0.56, 0);
    const chestCap = makeMesh(new THREE.SphereGeometry(0.2, 16, 12), shirtMat);
    chestCap.scale.set(1.04, 0.65, 0.94);
    addAt(this.torsoGroup, chestCap, 0, 0.69, 0);

    // T-shirt crew-neck collar.
    const collar = makeMesh(new THREE.TorusGeometry(0.13, 0.026, 8, 20), collarMat);
    collar.rotation.x = Math.PI / 2;
    addAt(this.torsoGroup, collar, 0, 0.745, 0);

    // Short stubby neck.
    const neck = makeMesh(new THREE.CylinderGeometry(0.085, 0.098, 0.08, 12), skinMat);
    addAt(this.torsoGroup, neck, 0, 0.77, 0);

    // Arms with t-shirt sleeves (arms[0] at -x is right arm when facing +z).
    const builtArms = [buildArm(skinMat, shirtMat, -1), buildArm(skinMat, shirtMat, 1)];
    this.arms = builtArms.map((a) => a.pivot);
    this.armParts = builtArms.map((a) => a.parts);
    this.torsoGroup.add(...this.arms);

    // Hand slot on right hand + carry anchor between raised hands.
    addAt(this.arms[0], this.rightHandSlot, 0, -0.26, 0.04);
    addAt(this.torsoGroup, this.carryAnchor, 0, 0.56, 0.42);

    // Oversized toy-chibi head (~52% of total character height).
    this.headGroup.position.set(0, 0.76, 0);
    this.torsoGroup.add(this.headGroup);

    const head = makeMesh(new THREE.SphereGeometry(0.395, 22, 16), skinMat);
    head.scale.set(1.06, 0.96, 1.0);
    addAt(this.headGroup, head, 0, 0.4, 0);

    // Cute rounded ears.
    for (const side of [-1, 1]) {
      const ear = makeMesh(new THREE.SphereGeometry(0.082, 12, 10), skinMat);
      ear.scale.set(0.62, 1.0, 0.82);
      addAt(this.headGroup, ear, side * 0.41, 0.37, -0.02);
    }

    // Expressive eyes with glossy catchlights & animated brows (sized for 45° isometric readability).
    for (const side of [-1, 1]) {
      const eye = makeMesh(new THREE.SphereGeometry(0.068, 14, 12), eyeMat, false, false);
      eye.scale.set(0.84, 1.2, 0.48);
      eye.rotation.y = side * 0.24;
      addAt(this.headGroup, eye, side * 0.148, 0.405, 0.362);
      this.eyeMeshes.push(eye);

      // Upper specular catchlight.
      const shineBig = makeMesh(new THREE.SphereGeometry(0.022, 8, 8), eyeShineMat, false, false);
      addAt(this.headGroup, shineBig, side * 0.148 + 0.018, 0.436, 0.388);
      this.shineMeshes.push(shineBig);

      // Tiny lower glint.
      const shineSmall = makeMesh(new THREE.SphereGeometry(0.011, 6, 6), eyeShineMat, false, false);
      addAt(this.headGroup, shineSmall, side * 0.148 - 0.014, 0.374, 0.388);
      this.shineMeshes.push(shineSmall);

      // Soft arched eyebrow.
      const brow = makeMesh(new THREE.CapsuleGeometry(0.014, 0.055, 4, 8), hairMat, false, false);
      brow.rotation.z = Math.PI / 2 - side * 0.12;
      brow.rotation.y = side * 0.24;
      addAt(this.headGroup, brow, side * 0.148, 0.505, 0.342);
      this.browMeshes.push(brow);

      // Warm rosy cheek blush.
      const blush = makeMesh(new THREE.SphereGeometry(0.052, 10, 8), blushMat, false, false);
      blush.scale.set(1.25, 0.68, 0.35);
      blush.rotation.y = side * 0.38;
      addAt(this.headGroup, blush, side * 0.23, 0.315, 0.328);
    }

    // Tiny button nose & swappable mouth (cheerful smile arc + open "O" / grin mouth).
    const nose = makeMesh(new THREE.SphereGeometry(0.032, 10, 8), skinMat, false, false);
    addAt(this.headGroup, nose, 0, 0.345, 0.4);

    this.smileMesh = makeMesh(new THREE.TorusGeometry(0.048, 0.012, 6, 12, Math.PI * 0.72), eyeMat, false, false);
    this.smileMesh.rotation.z = Math.PI * 1.14;
    addAt(this.headGroup, this.smileMesh, 0, 0.305, 0.375);

    this.openMouthMesh = makeMesh(new THREE.SphereGeometry(0.042, 10, 8), eyeMat, false, false);
    this.openMouthMesh.scale.set(0.95, 1.1, 0.35);
    this.openMouthMesh.visible = false;
    addAt(this.headGroup, this.openMouthMesh, 0, 0.275, 0.382);

    // Sculpted hair & optional player accessory.
    this.headGroup.add(buildHair(hairMat, hairStyle, look.accessory === 'cap'));
    if (look.accessory === 'cap') {
      this.headGroup.add(buildCap(accent));
    } else if (look.accessory === 'headband') {
      this.headGroup.add(buildHeadband(accent));
    }
  }

  /** Eases into a crouch (shorter, lower) while true. */
  setCrouch(crouching: boolean, dt: number): void {
    const target = crouching ? 1 : 0;
    this.crouchT += (target - this.crouchT) * Math.min(1, dt * 12);
  }

  /** Forward-leaning sprint dash posture while true. */
  setSprinting(sprinting: boolean): void {
    this.sprinting = sprinting;
  }

  /** Throw wind-up pose (`fraction` in 0..1; `sweet` adds tension shimmer in the sweet spot). */
  setThrowCharge(fraction: number, sweet = false): void {
    this.chargeTarget = Math.max(0, Math.min(1, fraction));
    this.chargeSweet = sweet;
  }

  /** Two-hands-forward carrying pose (e.g. Tumbang Preso taya carrying the tin can). */
  setCarrying(carrying: boolean): void {
    this.carrying = carrying;
  }

  /** Authentic Patintero bantay blocking stance (arms wide + side-shuffle). */
  setGuardStance(guarding: boolean): void {
    this.guarding = guarding;
  }

  /** Taguan seeker counting pose (hands over eyes, rhythmic counting nod). */
  setCounting(counting: boolean): void {
    this.counting = counting;
  }

  /** Half-transparent, e.g. while hidden in cover. */
  setGhost(ghost: boolean): void {
    if (ghost === this.ghost) return;
    this.ghost = ghost;
    this.group.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (!m) return;
      m.transparent = ghost;
      m.opacity = ghost ? 0.45 : 1;
      m.needsUpdate = true;
    });
  }

  /** Short squash-and-stretch, e.g. when tagged or celebrating. */
  squash(): void {
    this.squashT = 1;
  }

  /** Full 360° forward somersault / dodge roll along dir. */
  roll(dir: Vec2, duration = 0.3): void {
    this.startAction('roll', duration, dir.x, dir.z);
  }

  /** Low, snappy sideways juke slide along dir (Patintero). */
  dodgeSlide(dir: Vec2, duration = 0.22): void {
    this.startAction('dodgeSlide', duration, dir.x, dir.z);
  }

  /** Overhand slipper throw follow-through (extra punch on sweet-spot throws). */
  throwSlipper(sweet = false): void {
    this.startAction('throw', 0.28, 0, 0, sweet);
    if (sweet) this.squash();
  }

  /** Quick bend-down scoop/grab (picking up a slipper or picking up/setting down the can). */
  pickup(): void {
    this.startAction('pickup', 0.26);
  }

  /** Forward arm-out tag swipe / lunge. */
  lunge(): void {
    this.startAction('lunge', 0.26);
  }

  /** Startled hop when spotted in Taguan. */
  startle(): void {
    this.startAction('startle', 0.34);
  }

  /** Joyful arms-up victory jump. */
  celebrate(): void {
    this.startAction('celebrate', 0.54);
  }

  /** Optional explicit facial expression override (pass null to return to automatic expressions). */
  setExpression(expr: Expression | null): void {
    this.expressionOverride = expr;
  }

  /** Brief stumble/knockback recoil when tagged. */
  recoil(): void {
    this.startAction('recoil', 0.32);
    this.squash();
  }

  /** World-space position right between the character's raised carrying hands. */
  getCarryPosition(out = new THREE.Vector3()): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    return this.carryAnchor.getWorldPosition(out);
  }

  private startAction(kind: ActionKind, duration: number, dirX = 0, dirZ = 0, sweet = false): void {
    this.action = { kind, t: 0, duration, dirX, dirZ, sweet };
    if (kind === 'roll' && (Math.abs(dirX) > 1e-3 || Math.abs(dirZ) > 1e-3)) {
      this.heading = Math.atan2(dirX, dirZ);
    }
  }

  private updateExpression(dt: number): void {
    // Periodic natural blink during neutral/focused expressions.
    this.blinkCooldown -= dt;
    if (this.blinkCooldown <= 0) {
      this.blinkT = 0.12;
      this.blinkCooldown = 2.4 + Math.random() * 2.8;
    }
    this.blinkT = Math.max(0, this.blinkT - dt);
    const blinking = this.blinkT > 0;

    let expr: Expression = this.expressionOverride ?? 'happy';
    if (this.expressionOverride !== null) {
      // Explicit override requested by the scene.
    } else if (this.action?.kind === 'startle' || this.action?.kind === 'recoil') {
      expr = 'surprised';
    } else if (this.action?.kind === 'celebrate' || (this.action?.kind === 'throw' && this.action.sweet)) {
      expr = 'joy';
    } else if (this.action?.kind === 'roll' || this.action?.kind === 'dodgeSlide') {
      expr = 'strain';
    } else if (this.counting) {
      expr = 'closed';
    } else if (
      this.action?.kind === 'lunge'
      || this.action?.kind === 'throw'
      || this.chargeT > 0.2
      || this.sprintT > 0.35
      || this.guardT > 0.5
    ) {
      expr = 'focused';
    }

    let eyeScaleX = 0.84;
    let eyeScaleY = 1.2;
    let showShines = true;
    let browY = 0.505;
    let browTilt = -0.12; // negative = gentle arch, positive = determined V-angle
    let showOpenMouth = false;
    let openScaleX = 0.95;
    let openScaleY = 1.1;
    let smileScaleX = 1;
    let smileScaleY = 1;

    switch (expr) {
      case 'happy':
        if (blinking) {
          eyeScaleY = 0.18;
          showShines = false;
        }
        break;
      case 'focused':
        eyeScaleY = blinking ? 0.18 : 0.92;
        showShines = !blinking;
        browY = 0.482;
        browTilt = 0.28;
        smileScaleX = 0.85;
        smileScaleY = 0.55;
        break;
      case 'surprised':
        eyeScaleX = 1.02;
        eyeScaleY = 1.38;
        browY = 0.545;
        browTilt = -0.25;
        showOpenMouth = true;
        openScaleX = 0.9;
        openScaleY = 1.15;
        break;
      case 'joy':
        eyeScaleX = 1.05;
        eyeScaleY = 0.26;
        showShines = false;
        browY = 0.535;
        browTilt = -0.24;
        showOpenMouth = true;
        openScaleX = 1.35;
        openScaleY = 0.85;
        break;
      case 'closed':
        eyeScaleX = 0.96;
        eyeScaleY = 0.16;
        showShines = false;
        browY = 0.495;
        browTilt = -0.05;
        smileScaleX = 0.75;
        smileScaleY = 0.75;
        break;
      case 'strain':
        eyeScaleX = 0.98;
        eyeScaleY = 0.22;
        showShines = false;
        browY = 0.478;
        browTilt = 0.34;
        showOpenMouth = true;
        openScaleX = 1.05;
        openScaleY = 0.65;
        break;
    }

    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      this.eyeMeshes[i].scale.set(eyeScaleX, eyeScaleY, 0.48);
      this.browMeshes[i].position.y = browY;
      this.browMeshes[i].rotation.z = Math.PI / 2 + side * browTilt;
    }
    for (const s of this.shineMeshes) s.visible = showShines;

    this.smileMesh.visible = !showOpenMouth;
    this.smileMesh.scale.set(smileScaleX, smileScaleY, 1);
    this.openMouthMesh.visible = showOpenMouth;
    this.openMouthMesh.scale.set(openScaleX, openScaleY, 0.35);
  }

  /** Moves the rig to pos; facing follows movement unless an explicit heading is given. */
  place(pos: Vec2, dt: number, face?: number): void {
    const safeDt = Math.max(0, Math.min(dt, 0.1));
    this.idleTime += safeDt;

    // Advance one-shot action timer.
    if (this.action) {
      this.action.t += safeDt;
      if (this.action.t >= this.action.duration) {
        if (this.action.kind === 'roll' || this.action.kind === 'celebrate') this.squash();
        this.action = null;
      }
    }

    const dx = this.last ? pos.x - this.last.x : 0;
    const dz = this.last ? pos.z - this.last.z : 0;
    const moved = this.last ? distance(pos, this.last) : 0;
    if (this.last && moved > 1e-4 && moved < 1.5 && this.action?.kind !== 'roll') {
      const targetHeading = Math.atan2(dx, dz);
      const turnRate = Math.min(1, safeDt * 18);
      this.heading += shortestAngleDiff(this.heading, targetHeading) * turnRate;
    }
    const activeHeading = this.action?.kind === 'roll' ? this.heading : (face ?? this.heading);
    this.group.rotation.y = activeHeading;

    // Smoothly blend continuous pose weights.
    const blend = Math.min(1, safeDt * 14);
    this.sprintT += ((this.sprinting ? 1 : 0) - this.sprintT) * blend;
    this.carryT += ((this.carrying ? 1 : 0) - this.carryT) * blend;
    this.guardT += ((this.guarding ? 1 : 0) - this.guardT) * blend;
    this.countT += ((this.counting ? 1 : 0) - this.countT) * blend;
    this.chargeT += (this.chargeTarget - this.chargeT) * Math.min(1, safeDt * 18);

    const speed = safeDt > 0 && moved < 1.5 ? moved / safeDt : 0;
    const targetMove = speed > 0.3 ? Math.min(1, speed / 3) : 0;
    this.moveBlend += (targetMove - this.moveBlend) * blend;

    const cycleMul = 3.6 + this.sprintT * 1.1 + this.guardT * 0.9;
    if (speed > 0.3) {
      this.phase += safeDt * speed * cycleMul;
    } else {
      this.phase *= Math.max(0, 1 - safeDt * 8);
    }

    // --- 1. Base locomotion pose (walk / sprint / idle) ---
    let bodyY = 0;
    let bodyZ = 0;
    let spinX = 0;
    let spinZ = 0;

    const strideAmp = (0.85 + this.sprintT * 0.32) * this.moveBlend;
    const swing = Math.sin(this.phase) * strideAmp;
    let legLX = -swing;
    let legRX = swing;
    let legLZ = 0;
    let legRZ = 0;

    let armRX = -swing * (0.95 + this.sprintT * 0.25);
    let armLX = swing * (0.95 + this.sprintT * 0.25);
    let armRZ = -0.24 - this.sprintT * 0.1;
    let armLZ = 0.24 + this.sprintT * 0.1;

    const runBounce = Math.abs(Math.sin(this.phase)) * (0.095 + this.sprintT * 0.045) * this.moveBlend;
    const idleBob = Math.sin(this.idleTime * 2.8) * 0.016 * (1 - this.moveBlend);
    bodyY = runBounce + idleBob;

    let torsoX = (0.09 + this.sprintT * 0.24) * this.moveBlend + this.crouchT * 0.26;
    let torsoY = 0;
    let torsoZ = Math.cos(this.phase) * (0.055 + this.sprintT * 0.03) * this.moveBlend;

    const idleHeadTilt = Math.sin(this.idleTime * 1.5) * 0.045 * (1 - this.moveBlend);
    let headX = -this.crouchT * 0.14 - this.sprintT * 0.12 * this.moveBlend + Math.sin(this.phase * 2) * 0.04 * this.moveBlend;
    let headY = 0;
    let headZ = -Math.cos(this.phase) * 0.065 * this.moveBlend + idleHeadTilt;

    // --- 2. Continuous pose overlays ---
    // Patintero bantay blocking stance + energetic side-shuffle.
    if (this.guardT > 0.01) {
      const g = this.guardT;
      const shuffle = Math.abs(Math.sin(this.phase)) * this.moveBlend;
      const armWave = Math.sin(this.idleTime * 5 + this.phase * 0.5) * 0.12;
      armRZ = lerp(armRZ, -1.2 + armWave, g);
      armLZ = lerp(armLZ, 1.2 - armWave, g);
      armRX = lerp(armRX, -0.3 + Math.sin(this.phase) * 0.18 * this.moveBlend, g);
      armLX = lerp(armLX, -0.3 - Math.sin(this.phase) * 0.18 * this.moveBlend, g);
      legRZ = lerp(legRZ, -0.16 - shuffle * 0.28, g);
      legLZ = lerp(legLZ, 0.16 + shuffle * 0.28, g);
      legRX = lerp(legRX, Math.sin(this.phase) * 0.22 * this.moveBlend, g);
      legLX = lerp(legLX, -Math.sin(this.phase) * 0.22 * this.moveBlend, g);
      torsoX = lerp(torsoX, 0.2, g);
      bodyY -= 0.07 * g;
    }

    // Taguan seeker counting pose (hands covering eyes + gentle counting nod).
    if (this.countT > 0.01) {
      const ct = this.countT;
      const nod = Math.sin(this.idleTime * 5.2) * 0.09;
      armRX = lerp(armRX, -2.05, ct);
      armLX = lerp(armLX, -2.05, ct);
      armRZ = lerp(armRZ, 0.34, ct);
      armLZ = lerp(armLZ, -0.34, ct);
      headX = lerp(headX, 0.18 + nod, ct);
      torsoX = lerp(torsoX, 0.1, ct);
    }

    // Tumbang Preso taya carrying the tin can with both arms raised forward.
    if (this.carryT > 0.01) {
      const ca = this.carryT;
      armRX = lerp(armRX, -1.28, ca);
      armLX = lerp(armLX, -1.28, ca);
      armRZ = lerp(armRZ, 0.24, ca);
      armLZ = lerp(armLZ, -0.24, ca);
      torsoX = lerp(torsoX, -0.06 + this.moveBlend * 0.05, ca);
    }

    // Tumbang Preso throw wind-up / charge pose.
    if (this.chargeT > 0.01) {
      const ch = this.chargeT;
      const shiver = this.chargeSweet ? Math.sin(this.idleTime * 48) * 0.055 : 0;
      armRX = lerp(armRX, -2.35 + shiver, ch);
      armRZ = lerp(armRZ, -0.38, ch);
      armLX = lerp(armLX, -0.95, ch);
      armLZ = lerp(armLZ, 0.45, ch);
      torsoY = lerp(torsoY, -0.58 + shiver, ch);
      torsoX = lerp(torsoX, -0.14, ch);
      headY = lerp(headY, 0.42, ch);
      bodyY -= 0.06 * ch;
    }

    // --- 3. One-shot action clip overrides ---
    let extraStretchX = 0;
    let extraStretchY = 0;
    if (this.action) {
      const a = this.action;
      const u = Math.min(1, a.t / a.duration);
      const env = Math.sin(u * Math.PI);

      switch (a.kind) {
        case 'roll': {
          // Crisp 360° tucked forward somersault around SPIN_CENTER_Y.
          spinX = u * Math.PI * 2;
          bodyY = env * 0.28;
          torsoX = 0.45 * env;
          armRX = -1.1 * env;
          armLX = -1.1 * env;
          armRZ = 0.25 * env;
          armLZ = -0.25 * env;
          legRX = -0.9 * env;
          legLX = -0.9 * env;
          extraStretchY = -0.14 * env;
          extraStretchX = 0.14 * env;
          break;
        }
        case 'dodgeSlide': {
          // Low sideways dash-slide leaning sharply into dodgeDir.
          const rightX = Math.cos(activeHeading);
          const rightZ = -Math.sin(activeHeading);
          const localSide = Math.sign(a.dirX * rightX + a.dirZ * rightZ) || 1;
          bodyY = -0.14 * env;
          spinZ = -localSide * 0.54 * env;
          torsoX = 0.3 * env;
          armRX = 0.85 * env;
          armLX = 0.85 * env;
          armRZ = -0.75 * env;
          armLZ = 0.75 * env;
          legRZ = -0.45 * env;
          legLZ = 0.45 * env;
          extraStretchY = -0.12 * env;
          extraStretchX = 0.12 * env;
          break;
        }
        case 'throw': {
          // Snappy overhand whip from cocked back (-2.35) through follow-through (+0.95).
          const whip = Math.min(1, u * 2.1);
          const easeWhip = 1 - (1 - whip) * (1 - whip);
          const fadeOut = u > 0.6 ? 1 - (u - 0.6) / 0.4 : 1;
          armRX = lerp(armRX, lerp(-2.35, 0.95, easeWhip), fadeOut);
          armRZ = lerp(armRZ, -0.22, fadeOut);
          armLX = lerp(armLX, 0.55 * easeWhip, fadeOut);
          torsoY = lerp(torsoY, lerp(-0.52, 0.56, easeWhip), fadeOut);
          torsoX = lerp(torsoX, 0.26 * easeWhip, fadeOut);
          headY = lerp(headY, lerp(0.38, -0.3, easeWhip), fadeOut);
          if (a.sweet) {
            bodyY += env * 0.2;
            extraStretchY = 0.12 * env;
          }
          break;
        }
        case 'pickup': {
          // Quick bend-down scoop toward the ground.
          bodyY -= 0.14 * env;
          torsoX = lerp(torsoX, 0.92, env);
          headX = lerp(headX, -0.35, env);
          armRX = lerp(armRX, -0.75, env);
          armLX = lerp(armLX, -0.55, env);
          break;
        }
        case 'lunge': {
          // Quick arms-forward tag swipe.
          bodyZ = 0.26 * env;
          bodyY += 0.06 * env;
          torsoX = lerp(torsoX, 0.45, env);
          armRX = lerp(armRX, -1.75, env);
          armLX = lerp(armLX, -1.45, env);
          armRZ = lerp(armRZ, 0.15, env);
          armLZ = lerp(armLZ, -0.15, env);
          break;
        }
        case 'startle': {
          // Startled hop + arms flung up & out.
          bodyY += env * 0.34;
          torsoX = lerp(torsoX, -0.2, env);
          headX = lerp(headX, -0.22, env);
          armRX = lerp(armRX, -2.15, env);
          armLX = lerp(armLX, -2.15, env);
          armRZ = lerp(armRZ, -0.85, env);
          armLZ = lerp(armLZ, 0.85, env);
          extraStretchY = 0.14 * env;
          extraStretchX = -0.08 * env;
          break;
        }
        case 'celebrate': {
          // Big joyful victory leap with V-raised arms and playful wiggle.
          const hop = Math.abs(Math.sin(u * Math.PI * 2));
          bodyY += hop * 0.42;
          armRX = lerp(armRX, -2.75, env);
          armLX = lerp(armLX, -2.75, env);
          armRZ = lerp(armRZ, -0.5, env);
          armLZ = lerp(armLZ, 0.5, env);
          torsoZ += Math.sin(u * Math.PI * 4) * 0.14 * env;
          headZ += Math.sin(u * Math.PI * 4) * 0.12 * env;
          extraStretchY = 0.12 * hop;
          extraStretchX = -0.06 * hop;
          break;
        }
        case 'recoil': {
          // Knockback stumble when tagged.
          bodyY += env * 0.16;
          bodyZ = -0.2 * env;
          torsoX = lerp(torsoX, -0.46, env);
          headX = lerp(headX, -0.25, env);
          armRX = lerp(armRX, -1.2, env);
          armLX = lerp(armLX, -1.2, env);
          armRZ = lerp(armRZ, -0.95, env);
          armLZ = lerp(armLZ, 0.95, env);
          break;
        }
      }
    }

    // Apply computed transforms cleanly every frame.
    this.bodyRoot.position.set(0, bodyY, bodyZ);
    this.spinPivot.rotation.set(spinX, 0, spinZ);
    this.torsoGroup.rotation.set(torsoX, torsoY, torsoZ);
    this.headGroup.rotation.set(headX, headY, headZ);
    this.legs[0].rotation.set(legRX, 0, legRZ);
    this.legs[1].rotation.set(legLX, 0, legLZ);
    this.arms[0].rotation.set(armRX, 0, armRZ);
    this.arms[1].rotation.set(armLX, 0, armLZ);
    this.updateExpression(safeDt);

    // Squash-and-stretch and crouch scaling.
    this.squashT = Math.max(0, this.squashT - safeDt * 3.5);
    const k = Math.sin(this.squashT * Math.PI) * this.squashT;
    const c = this.crouchT * 0.32;
    const breathe = Math.sin(this.idleTime * 2.8) * 0.015 * (1 - this.moveBlend);
    this.group.scale.set(
      1 + 0.24 * k + c * 0.28 - breathe * 0.5 + extraStretchX,
      (1 - 0.28 * k) * (1 - c) + breathe + extraStretchY,
      1 + 0.24 * k + c * 0.28 - breathe * 0.5 + extraStretchX,
    );

    this.group.position.set(pos.x, 0, pos.z);
    this.last = { x: pos.x, z: pos.z };
  }

  /**
   * Point each arm (0 = the -x side, 1 = the +x side) at a world-space target and stretch the forearm
   * so it ends `gap` short of it, hiding the mitten hands (e.g. so boxing gloves replace them).
   * Call after place() every frame; pass null to restore the normal arms.
   */
  reachArmsTo(targets: readonly [THREE.Vector3, THREE.Vector3] | null, gap = 0): void {
    for (let i = 0; i < this.arms.length; i++) {
      const arm = this.arms[i];
      const parts = this.armParts[i];
      const target = targets?.[i];
      for (const m of parts.rest) m.visible = !target;
      parts.stretch.visible = !!target;
      if (!target || !arm.parent) continue;

      arm.parent.updateWorldMatrix(true, false);
      const dir = arm.parent.worldToLocal(_reachTmp.copy(target)).sub(arm.position);
      const len = dir.length();
      if (len < 1e-4) continue;
      arm.quaternion.setFromUnitVectors(_down, dir.divideScalar(len));
      parts.stretch.scale.set(1, Math.max(0.05, len - gap), 1);
    }
  }

  wavePose(time: number): void {
    this.arms[0].rotation.set(-0.35, 0, -2.24 + 0.36 * Math.sin(time * 13));
  }

  /** Apply a foot flick after the normal walking pose. */
  kickPose(strength: number): void {
    this.legs[0].rotation.x -= 1.32 * strength;
    this.legs[0].rotation.z += 0.38 * strength;
    this.torsoGroup.rotation.x -= 0.22 * strength;
  }

  /** World-space shoulder position of arm `index` (0 = the -x side, 1 = the +x side). */
  shoulderWorldPosition(index: 0 | 1, out: THREE.Vector3): THREE.Vector3 {
    return this.arms[index].getWorldPosition(out);
  }
}
