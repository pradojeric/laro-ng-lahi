import type { CharacterRig } from '../../entities/character.js';
import type { KickTiming } from './ball.js';

export interface KickAnim {
  active: boolean;
  t: number;
  duration: number;
  tier: KickTiming;
  foot: 0 | 1;
}

export interface ThrowAnim {
  active: boolean;
  t: number;
  duration: number;
  kind: 'throw' | 'pitch';
  faceYaw: number | null;
}

export function createKickAnim(): KickAnim {
  return { active: false, t: 0, duration: 0.28, tier: 'good', foot: 0 };
}

export function createThrowAnim(): ThrowAnim {
  return { active: false, t: 0, duration: 0.36, kind: 'throw', faceYaw: null };
}

/** Layered kickball follow-through overlay applied after CharacterRig.place(). */
export function applyKickOverlay(rig: CharacterRig, anim: KickAnim, dt: number): void {
  if (!anim.active) return;
  anim.t += dt;
  if (anim.t >= anim.duration) {
    anim.active = false;
    return;
  }
  const u = anim.t / anim.duration;
  const arc = u < 0.3 ? Math.sin((u / 0.3) * (Math.PI / 2)) : Math.cos(((u - 0.3) / 0.7) * (Math.PI / 2));
  const hop = Math.sin(u * Math.PI);
  const sweet = anim.tier === 'sweet';
  const bodyRoot = rig.group.children[0];
  const rigRoot = bodyRoot?.children[0]?.children[0];
  const kickingLeg = rigRoot?.children[anim.foot === 0 ? 0 : 1];
  const plantLeg = rigRoot?.children[anim.foot === 0 ? 1 : 0];
  const torso = rigRoot?.children[2];
  const side = anim.foot === 0 ? -1 : 1;

  if (bodyRoot) bodyRoot.position.y += hop * (sweet ? 0.22 : 0.1);
  if (kickingLeg) {
    kickingLeg.rotation.x -= (sweet ? 1.55 : 1.15) * arc;
    kickingLeg.rotation.z += side * 0.22 * arc;
  }
  if (plantLeg) plantLeg.rotation.x += 0.24 * arc;
  if (torso) torso.rotation.x -= (sweet ? 0.32 : 0.18) * arc;
}

/**
 * Layered overhand/sidearm fielding throw and underhand pitch-roll overlays.
 * Runs right after CharacterRig.place() (which resets all limb/body transforms each frame),
 * so limbs always decay cleanly back to normal idle/run poses with zero drift.
 */
export function applyThrowOverlay(rig: CharacterRig, anim: ThrowAnim, dt: number): void {
  if (!anim.active) return;
  anim.t += dt;
  if (anim.t >= anim.duration) {
    anim.active = false;
    anim.faceYaw = null;
    return;
  }
  const u = anim.t / anim.duration;
  const bodyRoot = rig.group.children[0];
  const rigRoot = bodyRoot?.children[0]?.children[0];
  const torso = rigRoot?.children[2];
  const rightArm = torso?.children[7];
  const leftArm = torso?.children[8];
  const fadeOut = u > 0.62 ? 1 - (u - 0.62) / 0.38 : 1;

  if (anim.kind === 'pitch') {
    // Underhand bowling/rolling swing: brief backswing (0..0.28), low forward roll release (0.28..0.62), smooth decay.
    const swing = u < 0.28 ? u / 0.28 : 1;
    const release = u < 0.28 ? 0 : Math.min(1, (u - 0.28) / 0.34);
    const easeRel = 1 - (1 - release) * (1 - release);
    const armTarget = u < 0.28 ? 0.95 * swing : 0.95 + (-1.38 - 0.95) * easeRel;
    if (bodyRoot) {
      bodyRoot.position.y -= (0.08 * swing + 0.08 * easeRel) * fadeOut;
      bodyRoot.position.z += 0.24 * easeRel * fadeOut;
    }
    if (torso) {
      torso.rotation.x += (0.14 * swing + 0.34 * easeRel) * fadeOut;
      torso.rotation.y += (-0.34 * swing + 0.72 * easeRel) * fadeOut;
    }
    if (rightArm) {
      rightArm.rotation.x = armTarget * fadeOut + rightArm.rotation.x * (1 - fadeOut);
      rightArm.rotation.z -= 0.14 * fadeOut;
    }
    if (leftArm) leftArm.rotation.x += 0.55 * easeRel * fadeOut;
  } else {
    // Fielding overhand/sidearm throw lunge + torso twist follow-through (layered on top of rig.throwSlipper).
    const env = Math.sin(u * Math.PI);
    const whip = Math.min(1, u * 2.4);
    const easeWhip = 1 - (1 - whip) * (1 - whip);
    if (bodyRoot) bodyRoot.position.z += 0.28 * env;
    if (torso) {
      torso.rotation.x += 0.2 * easeWhip * fadeOut;
      torso.rotation.y += 0.28 * easeWhip * fadeOut;
    }
    if (rightArm) rightArm.rotation.z -= 0.28 * easeWhip * fadeOut;
  }
}
