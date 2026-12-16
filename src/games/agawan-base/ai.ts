import { IDLE_INPUT, type InputCommand, type Vec2 } from '../../core/types';
import { add, clamp, directionTo, distance, length, normalize, scale, sub } from '../../core/vec2';
import {
  canTag, carrierOf, enemyBase, isCarrier, isInOwnBase, otherTeam, ownBase, prisonFor, tuningFor,
  type AgawanState, type Participant,
} from './sim';

/** Deterministic lateral lane offset per slot so raiders spread out instead of clumping. */
const LANE_OFFSETS = [0, -3.2, 3.2, 4.2, -4.2] as const;

/** Slots that hang back to guard their base: one in 3v3, two in 5v5. */
const isDefenderSlot = (s: AgawanState, me: Participant): boolean =>
  me.slot === 2 || (s.teamSize === 5 && me.slot === 4);

export type AiIntent =
  | 'carry' | 'grab' | 'return' | 'escort'
  | 'evade' | 'defend' | 'recharge' | 'rescue' | 'hunt' | 'raid';

export interface AiDecision {
  intent: AiIntent;
  target: Vec2;
  sprint: boolean;
  dodge: boolean;
}

/**
 * Computes a tactical target for one AI participant in Agawan Base (3v3 or 5v5).
 * Pure & deterministic: depends only on current state and the participant's slot/role.
 */
export function decideMove(s: AgawanState, me: Participant): AiDecision {
  const arena = s.arena;
  const myBase = ownBase(arena, me.team);
  const theirBase = enemyBase(arena, me.team);
  const tune = tuningFor(s.level);
  const opponents = s.participants.filter((p) => p.team !== me.team && p.status === 'active');
  const teammates = s.participants.filter((p) => p.team === me.team && p.id !== me.id);
  const prisoners = teammates.filter((p) => p.status === 'prisoner');

  // Identify nearest threat (enemy who can tag me) and nearest prey (enemy I can tag).
  let nearestThreat: Participant | null = null;
  let threatDist = Infinity;
  let nearestPrey: Participant | null = null;
  let preyDist = Infinity;
  let enemyThreateningBase: Participant | null = null;
  let enemyBaseThreatDist = Infinity;
  let freshestEnemyTouch = -Infinity;

  for (const opp of opponents) {
    const d = distance(me.pos, opp.pos);
    if (opp.baseTouchTime > freshestEnemyTouch) freshestEnemyTouch = opp.baseTouchTime;
    if (canTag(arena, opp, me) && d < threatDist) {
      threatDist = d;
      nearestThreat = opp;
    }
    if (canTag(arena, me, opp) && d < preyDist) {
      preyDist = d;
      nearestPrey = opp;
    }
    const dBase = distance(opp.pos, myBase);
    if (dBase < enemyBaseThreatDist) {
      enemyBaseThreatDist = dBase;
      enemyThreateningBase = opp;
    }
  }

  const distToEnemyBase = distance(me.pos, theirBase);
  const distToMyBase = distance(me.pos, myBase);

  const defender = isDefenderSlot(s, me);
  const clampToArena = (p: Vec2, margin = 0): Vec2 => ({
    x: clamp(p.x, -arena.halfWidth + margin, arena.halfWidth - margin),
    z: clamp(p.z, -arena.halfLength + margin, arena.halfLength - margin),
  });

  // 0. Carrying the enemy flag: run it home, veering away from anyone who can tag us.
  if (isCarrier(s, me)) {
    if (nearestThreat && threatDist < 3.3) {
      const away = directionTo(nearestThreat.pos, me.pos);
      const toBase = directionTo(me.pos, myBase);
      const dir = normalize(add(scale(away, 0.6), scale(toBase, 0.9)));
      return {
        intent: 'carry',
        target: clampToArena(add(me.pos, scale(dir, 3.5)), 0.6),
        sprint: true,
        dodge: threatDist < 1.35 && me.dodge.cooldown === 0,
      };
    }
    return { intent: 'carry', target: myBase, sprint: !!nearestThreat && threatDist < 6 && me.stamina.value > 0.3, dodge: false };
  }

  const enemyFlag = s.flags[otherTeam(me.team)];
  const ownFlag = s.flags[me.team];
  const enemyCarrier = carrierOf(s, me.team);
  const teamCarrier = carrierOf(s, otherTeam(me.team));
  const safeFromThreat = !nearestThreat || threatDist > 1.3;

  // 1. Grab the enemy flag: on their base's doorstep, or lying dropped on the field.
  if (enemyFlag.holder === null && safeFromThreat) {
    if (enemyFlag.atBase && distToEnemyBase < 3.0) {
      return { intent: 'grab', target: theirBase, sprint: true, dodge: threatDist < 1.8 };
    }
    const distToFlag = distance(me.pos, enemyFlag.pos);
    if (!enemyFlag.atBase && (distToFlag < 4 || (!defender && distToFlag < distToEnemyBase))) {
      return { intent: 'grab', target: enemyFlag.pos, sprint: distToFlag < 7, dodge: false };
    }
  }

  // 2. Evade an immediate threat who can tag us (unless we're already safe in own base).
  if (nearestThreat && threatDist < 3.3 && !isInOwnBase(arena, me)) {
    const away = directionTo(nearestThreat.pos, me.pos);
    const toBase = directionTo(me.pos, myBase);
    // Blend running away with retreating toward our base to recharge.
    const fleeDir = normalize(add(scale(away, 0.7), scale(toBase, 0.55)));
    const target = {
      x: clamp(me.pos.x + fleeDir.x * 3.5, -arena.halfWidth + 0.6, arena.halfWidth - 0.6),
      z: clamp(me.pos.z + fleeDir.z * 3.5, -arena.halfLength + 0.6, arena.halfLength - 0.6),
    };
    return {
      intent: 'evade',
      target,
      sprint: threatDist < 2.5,
      dodge: threatDist < 1.35 && me.dodge.cooldown === 0,
    };
  }

  // 2b. Send our dropped flag home by touching it.
  if (ownFlag.holder === null && !ownFlag.atBase && distance(me.pos, ownFlag.pos) < (defender ? 9 : 6)) {
    return { intent: 'return', target: ownFlag.pos, sprint: true, dodge: false };
  }

  // 2c. Chase down the enemy carrying our flag.
  if (enemyCarrier && canTag(arena, me, enemyCarrier)) {
    const d = distance(me.pos, enemyCarrier.pos);
    if (defender || d < 9) {
      return {
        intent: 'defend',
        target: clampToArena(add(enemyCarrier.pos, scale(enemyCarrier.vel, tune.lead))),
        sprint: me.stamina.value > 0.2,
        dodge: false,
      };
    }
  }

  // 2d. Escort our carrier: tag whoever is chasing them, otherwise run beside them.
  // The captured human player still comes first.
  if (teamCarrier && !defender && !prisoners.some((p) => p.isPlayer)) {
    let chaser: Participant | null = null;
    let chaserDist = Infinity;
    for (const opp of opponents) {
      const d = distance(opp.pos, teamCarrier.pos);
      if (canTag(arena, opp, teamCarrier) && d < chaserDist) {
        chaserDist = d;
        chaser = opp;
      }
    }
    if (chaser && chaserDist < 5 && canTag(arena, me, chaser)) {
      return {
        intent: 'escort',
        target: clampToArena(add(chaser.pos, scale(chaser.vel, tune.lead))),
        sprint: me.stamina.value > 0.25,
        dodge: false,
      };
    }
    const laneX = LANE_OFFSETS[me.slot % LANE_OFFSETS.length] * 0.35;
    return {
      intent: 'escort',
      target: clampToArena({ x: teamCarrier.pos.x + laneX, z: teamCarrier.pos.z }),
      sprint: distance(me.pos, teamCarrier.pos) > 4 && me.stamina.value > 0.4,
      dodge: false,
    };
  }

  // 3. Defend our own base if an enemy is closing in on it.
  const baseAlertRange = defender ? 9.5 : 6.2;
  if (enemyThreateningBase && enemyBaseThreatDist < baseAlertRange) {
    if (canTag(arena, me, enemyThreateningBase)) {
      const leadPos = add(enemyThreateningBase.pos, scale(enemyThreateningBase.vel, tune.lead));
      return {
        intent: 'defend',
        target: {
          x: clamp(leadPos.x, -arena.halfWidth, arena.halfWidth),
          z: clamp(leadPos.z, -arena.halfLength, arena.halfLength),
        },
        sprint: distance(me.pos, enemyThreateningBase.pos) < 5.5,
        dodge: false,
      };
    }
    // We can't tag them yet -> quickly touch our own base to get fresher tag power!
    if (distToMyBase > arena.baseRadius * 0.7) {
      return { intent: 'recharge', target: myBase, sprint: enemyBaseThreatDist < 5.0, dodge: false };
    }
  }

  // 4. Rescue captured teammates (always prioritize if the human player is captured!).
  if (prisoners.length > 0 && (!defender || prisoners.some((p) => p.isPlayer))) {
    const targetPrisoner = prisoners.find((p) => p.isPlayer) ?? prisoners[0];
    // Recharge first if we are right next to our own base and stale.
    const stale = freshestEnemyTouch > me.baseTouchTime + 0.4;
    if (stale && distToMyBase < 3.2) {
      return { intent: 'recharge', target: myBase, sprint: false, dodge: false };
    }
    return {
      intent: 'rescue',
      target: targetPrisoner.pos,
      sprint: distance(me.pos, targetPrisoner.pos) < 6.0 && me.stamina.value > 0.35,
      dodge: false,
    };
  }

  // 5. Hunt a nearby targetable opponent.
  const huntRange = defender ? 7.0 : 5.2;
  if (nearestPrey && preyDist < huntRange) {
    const leadPos = add(nearestPrey.pos, scale(nearestPrey.vel, tune.lead));
    return {
      intent: 'hunt',
      target: {
        x: clamp(leadPos.x, -arena.halfWidth, arena.halfWidth),
        z: clamp(leadPos.z, -arena.halfLength, arena.halfLength),
      },
      sprint: preyDist < 3.8 && tune.aggression > 0.4 && me.stamina.value > 0.25,
      dodge: false,
    };
  }

  // 6. Recharge at own base if our base touch is stale and we aren't already deep in enemy territory.
  const isStale = freshestEnemyTouch > me.baseTouchTime + 1.2 || s.elapsed - me.baseTouchTime > 6.5;
  if (isStale && distToEnemyBase > 5.5) {
    return { intent: 'recharge', target: myBase, sprint: false, dodge: false };
  }

  // 7. Defender slot patrols near own base when no immediate threat; otherwise raid enemy base.
  if (defender) {
    // In 5v5 the second guard (slot 4) holds a step further out so the two don't stack.
    const guardDepth = me.slot === 4 ? 5.0 : 3.0;
    const guardZ = me.team === 'blue' ? myBase.z + guardDepth : myBase.z - guardDepth;
    const patrolX = enemyThreateningBase ? clamp(enemyThreateningBase.pos.x * 0.5, -3.5, 3.5) : 0;
    return { intent: 'defend', target: { x: patrolX, z: guardZ }, sprint: false, dodge: false };
  }

  // Raid along this slot's lane, curving around any opponent who can tag us.
  const laneX = LANE_OFFSETS[me.slot % LANE_OFFSETS.length];
  const progress = clamp(1 - distToEnemyBase / (arena.halfLength * 2), 0, 1);
  // Funnel toward the base center as we get closer.
  const waypoint: Vec2 = {
    x: laneX * (1 - progress * 0.85),
    z: theirBase.z,
  };
  let moveTarget = waypoint;
  if (nearestThreat && threatDist < 5.5) {
    const lateralSign = me.pos.x >= nearestThreat.pos.x ? 1 : -1;
    moveTarget = {
      x: clamp(me.pos.x + lateralSign * 3.0, -arena.halfWidth + 0.8, arena.halfWidth - 0.8),
      z: waypoint.z,
    };
  }
  return {
    intent: 'raid',
    target: moveTarget,
    sprint: distToEnemyBase < 7.0 && me.stamina.value > 0.3 && tune.aggression > 0.35,
    dodge: false,
  };
}

/**
 * Drives one AI participant, re-evaluating decisions on a reaction interval
 * so bots feel lively and human-like rather than jittering every tick.
 */
export class AgawanBrain {
  private timer = 0;
  private current: AiDecision | null = null;
  private dodgeHeld = false;

  constructor(
    readonly participantId: string,
    /** Small per-bot offset so teammates don't all re-think on the exact same tick. */
    private readonly lag = 0,
  ) {}

  think(s: AgawanState, dt: number): InputCommand {
    const me = s.participants.find((p) => p.id === this.participantId);
    if (!me || me.status !== 'active') {
      this.dodgeHeld = false;
      return IDLE_INPUT;
    }

    this.timer -= dt;
    if (this.timer <= 0 || !this.current) {
      const tune = tuningFor(s.level);
      this.timer = tune.reaction + this.lag;
      this.current = decideMove(s, me);
    }

    const diff = sub(this.current.target, me.pos);
    const dist = length(diff);
    const move = dist > 0.2 ? scale(normalize(diff), Math.min(1, dist * 1.4)) : { x: 0, z: 0 };

    // Edge-trigger dodge cleanly.
    const wantDodge = this.current.dodge && !this.dodgeHeld;
    this.dodgeHeld = this.current.dodge;
    if (wantDodge) this.current.dodge = false;

    return {
      ...IDLE_INPUT,
      move,
      sprint: this.current.sprint && dist > 0.4,
      dodge: wantDodge,
    };
  }
}

/** Helper exported for tests: prison center for a given team. */
export { prisonFor };
