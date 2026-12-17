import { IDLE_INPUT, type InputCommand, type Vec2 } from '../../core/types';
import { add, angleDiff, angleOf, directionTo, distance, fromAngle, sub } from '../../core/vec2';
import type { NavGrid } from '../../entities/nav-grid';
import { BASE, OBSTACLE_BOXES } from './map';
import { audibleNoise, canSee, seekerTuning, tuningFor, type TaguanState } from './sim';

const LOOK_TIME = 1.4;
/** Seconds between re-pathing toward a noise it keeps hearing. */
const HEAR_REPATH = 0.5;
/** A spot this close counts as checked even if it's out of view. */
const CHECK_RADIUS = 1.5;

/**
 * The seeker. It never reads where the hider is: only what it sees (the sim switches to
 * racing on a sighting) and audible sprints and late directional clues. It checks hiding spots it hasn't
 * checked yet, counting any spot it has had in view, goes to the last place it heard the
 * hider and looks around there, and races to base once the hider is spotted.
 */
export class SeekerBrain {
  private path: Vec2[] = [];
  private lookTimer = 0;
  private lookBase = 0;
  private hearTimer = 0;
  private readonly checked = new Set<number>();
  private racing = false;
  private lastClue: TaguanState['clue'] = null;
  /** Where it's walking: a hiding spot or a heard noise. */
  private dest: Vec2 | null = null;

  constructor(
    private readonly nav: NavGrid,
    private readonly spots: readonly Vec2[],
    private readonly rng: () => number = Math.random,
  ) {}

  /** Current destination, for tests and debugging. */
  get destination(): Vec2 | null {
    return this.dest;
  }

  get checkedCount(): number {
    return this.checked.size;
  }

  think(s: TaguanState, dt: number): InputCommand {
    if (s.phase === 'counting' || s.phase === 'over') return IDLE_INPUT;
    const me = s.seeker.pos;

    if (s.phase === 'racing') {
      if (!this.racing) {
        this.racing = true;
        this.goTo(me, BASE);
      }
      return this.follow(me);
    }

    if (this.racing) {
      this.racing = false;
      this.path = [];
      this.dest = null;
      this.lookTimer = 0;
    }
    const tune = seekerTuning(s);
    this.markChecked(s, tune);

    this.hearTimer -= dt;
    const heard = audibleNoise(s);
    if (heard && this.hearTimer <= 0) {
      this.hearTimer = HEAR_REPATH;
      this.lookTimer = 0;
      this.goTo(me, heard);
    } else if (!heard && s.clue && this.lastClue !== s.clue) {
      this.lastClue = s.clue;
      const { angle } = s.clue;
      const candidates = this.spots.filter((p, i) => !this.checked.has(i)
        && Math.abs(angleDiff(angle, angleOf(sub(p, me)))) <= Math.PI / 6);
      if (candidates.length) {
        this.lookTimer = 0;
        this.goTo(me, candidates[Math.floor(this.rng() * candidates.length)]);
      }
    }

    if (this.lookTimer > 0) {
      this.lookTimer -= dt;
      if (this.lookTimer > 0) {
        const a = this.lookBase + Math.sin((LOOK_TIME - this.lookTimer) * 4) * 1.1;
        return { ...IDLE_INPUT, aim: add(me, fromAngle(a)) };
      }
      this.pickNext(me, tune.searchChoices);
    }

    if (this.path.length === 0) {
      if (this.dest) {
        // Arrived at a spot or a noise: look around before moving on.
        this.dest = null;
        this.lookTimer = LOOK_TIME;
        this.lookBase = s.seeker.facing;
        return IDLE_INPUT;
      }
      this.pickNext(me, tune.searchChoices);
    }
    return this.follow(me);
  }

  /** Spots it is standing near or can see are checked; once all are, it starts over. */
  private markChecked(s: TaguanState, vision: ReturnType<typeof tuningFor>): void {
    this.spots.forEach((p, i) => {
      if (this.checked.has(i)) return;
      if (distance(p, s.seeker.pos) < CHECK_RADIUS || canSee(s.seeker, p, OBSTACLE_BOXES, vision)) this.checked.add(i);
    });
    if (this.checked.size >= this.spots.length) this.checked.clear();
  }

  /** Picks at random among the few nearest unchecked spots; fewer choices at higher levels. */
  private pickNext(me: Vec2, choices: number): void {
    const open = this.spots
      .map((p, i) => ({ p, i, d: distance(me, p) }))
      .filter((c) => !this.checked.has(c.i))
      .sort((a, b) => a.d - b.d)
      .slice(0, Math.max(1, choices));
    if (open.length === 0) return;
    this.goTo(me, open[Math.floor(this.rng() * open.length)].p);
  }

  private goTo(me: Vec2, to: Vec2): void {
    this.dest = { x: to.x, z: to.z };
    this.path = this.nav.findPath(me, to);
  }

  private follow(me: Vec2): InputCommand {
    while (this.path.length > 0 && distance(me, this.path[0]) < 0.25) this.path.shift();
    if (this.path.length === 0) return IDLE_INPUT;
    return { ...IDLE_INPUT, move: directionTo(me, this.path[0]) };
  }
}
