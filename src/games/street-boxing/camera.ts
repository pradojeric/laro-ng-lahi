import { add, directionTo, distance, scale } from '../../core/vec2';
import { cameraSide } from './footwork';
import { MAT_HEIGHT } from './types';
import type { CameraShot } from '../../core/rig-camera';
import type { StreetBoxingState } from './types';

/** Vertical field of view of the broadcast camera, in degrees. */
const FOV = 38;
const HALF_FOV_TAN = Math.tan(((FOV / 2) * Math.PI) / 180);
/** Space kept around the two fighters, in metres of ring. */
const FRAME_MARGIN = 3.0;
const MIN_DISTANCE = 4.4;

/** Fighters plus their overhead bars stand ~2.1m tall; never frame tighter than this much height. */
const MIN_FRAME_HEIGHT = 3.3;
/**
 * Follow part of the action along the fighting axis to keep the corners in perspective.
 */
const SLIDE_FOLLOW = 0.6;
const EYE_HEIGHT = 1.95;
const LOOK_HEIGHT = 1.2;
/**
 * During a count the lens zooms to this fraction of the normal field of view, looking low at the downed fighter.
 * Use the lens for the push-in without moving the camera through a fighter.
 */
const KNOCKDOWN_ZOOM = 0.75;
const KNOCKDOWN_LOOK_HEIGHT = 0.6;
/** Replays swing slowly around the action, from this angle (radians) to its negative, and push in a little. */
const REPLAY_ORBIT = 0.3;
const REPLAY_ZOOM = 0.85;

/**
 * Low, close "broadcast" shot from the side of the ring. It widens when the fighters drift apart,
 * tightens on exchanges, and zooms in on a downed fighter during the count.
 * The player stands on the left of the screen, the opponent on the right.
 */
export function broadcastShot(state: StreetBoxingState, aspect: number): CameraShot {
  const p = state.player.pos;
  const o = state.opponent.pos;
  const kd = state.knockdown;

  const downed = state.phase === 'knockdown' && kd ? (kd.who === 'player' ? p : o) : null;
  // On a knockdown, frame mostly the downed fighter while keeping the standing one in view.
  const center = scale(add(p, o), 0.5);
  const mid = downed === null ? center : add(scale(center, 0.6), scale(downed, 0.4));
  const gap = distance(p, o);
  // Distance that fits the fighters plus margin across the screen width and a full body vertically.
  const fitWidth = (gap + FRAME_MARGIN) / (2 * HALF_FOV_TAN * Math.max(0.3, aspect));
  const fitHeight = MIN_FRAME_HEIGHT / (2 * HALF_FOV_TAN);
  const range = Math.max(MIN_DISTANCE, fitWidth, fitHeight);
  const axis = directionTo(o, p);
  const slide = (mid.x * axis.x + mid.z * axis.z) * (SLIDE_FOLLOW - 1);
  const depth = Math.sqrt(range ** 2 - slide ** 2);
  const eye = add(add(mid, scale(axis, slide)), scale(cameraSide(p, o), depth));
  return {
    position: { ...eye, y: MAT_HEIGHT + EYE_HEIGHT + (range - MIN_DISTANCE) * 0.12 },
    target: { ...mid, y: MAT_HEIGHT + (downed === null ? LOOK_HEIGHT : KNOCKDOWN_LOOK_HEIGHT) },
    // Portrait screens are already width-limited: zooming would crop the downed fighter.
    fov: downed !== null && aspect >= 1 ? FOV * KNOCKDOWN_ZOOM : FOV,
  };
}

/**
 * Slow-motion replay shot: the broadcast framing of the replayed moment, slowly orbiting the action.
 * `progress` runs 0..1 through the replay; `cut` jumps the camera there instead of easing.
 */
export function replayShot(state: StreetBoxingState, aspect: number, progress: number, cut: boolean): CameraShot {
  const base = broadcastShot(state, aspect);
  const angle = REPLAY_ORBIT * (1 - 2 * progress);
  const dx = base.position.x - base.target.x;
  const dz = base.position.z - base.target.z;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    position: { x: base.target.x + dx * cos - dz * sin, y: base.position.y, z: base.target.z + dx * sin + dz * cos },
    target: base.target,
    fov: aspect >= 1 ? base.fov * REPLAY_ZOOM : base.fov,
    cut,
  };
}
