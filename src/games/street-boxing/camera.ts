import type { CameraShot } from '../../core/rig-camera';
import type { StreetBoxingState } from './types';

/** Vertical field of view of the broadcast camera, in degrees. */
const FOV = 38;
const HALF_FOV_TAN = Math.tan(((FOV / 2) * Math.PI) / 180);
/** Space kept around the two fighters, in metres of ring. */
const FRAME_MARGIN = 3.0;
const MIN_DISTANCE = 4.4;
const MAX_DISTANCE = 15;
/** Fighters plus their overhead bars stand ~2.1m tall; never frame tighter than this much height. */
const MIN_FRAME_HEIGHT = 3.3;
/**
 * The camera sits off the ring's side (+x) and slides along it only this fraction of the way to the action,
 * so near the ring ends it looks slightly outward and the corner posts stay behind the fighters.
 */
const SLIDE_FOLLOW = 0.6;
const EYE_HEIGHT = 1.95;
const LOOK_HEIGHT = 1.2;
/**
 * During a count the lens zooms to this fraction of the normal field of view, looking low at the downed fighter.
 * Zooming instead of moving keeps the camera outside the ropes.
 */
const KNOCKDOWN_ZOOM = 0.75;
const KNOCKDOWN_LOOK_HEIGHT = 0.6;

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
  const mid = downed === null ? (p + o) * 0.5 : (p + o) * 0.2 + downed * 0.6;
  const gap = Math.abs(p - o);
  // Distance that fits the fighters plus margin across the screen width and a full body vertically.
  const fitWidth = (gap + FRAME_MARGIN) / (2 * HALF_FOV_TAN * Math.max(0.3, aspect));
  const fitHeight = MIN_FRAME_HEIGHT / (2 * HALF_FOV_TAN);
  const distance = Math.min(MAX_DISTANCE, Math.max(MIN_DISTANCE, fitWidth, fitHeight));
  const camZ = mid * SLIDE_FOLLOW;
  const side = Math.sqrt(Math.max(0, distance * distance - (mid - camZ) ** 2));

  return {
    position: { x: side, y: EYE_HEIGHT + (distance - MIN_DISTANCE) * 0.12, z: camZ },
    target: { x: 0, y: downed === null ? LOOK_HEIGHT : KNOCKDOWN_LOOK_HEIGHT, z: mid },
    // Portrait screens are already width-limited: zooming would crop the downed fighter.
    fov: downed !== null && aspect >= 1 ? FOV * KNOCKDOWN_ZOOM : FOV,
  };
}
