import { Positioning } from './positioning';
import { distance } from '../../core/vec2';
import { PUNCH_SPEC } from './punches';
import {
  IDLE_BOXER_INPUT,
  SLIP_STAMINA_COST,
  TIRED_STAMINA,
  type BoxerInput,
  type ChallengerProfile,
  type FighterId,
  type FighterState,
  type Hand,
  type PunchKind,
  type Side,
  type StreetBoxingState,
} from './types';

/** Deterministic pseudo-random helper so AI stays varied without flaky tests. */
function nextRand(seed: number): [number, number] {
  const next = (seed * 1664525 + 1013904223) >>> 0;
  return [next, next / 0x100000000];
}

/** Guard held this long by the foe makes the AI favour hooks and uppercuts. */
const TURTLE_TIME = 1.2;
/** Tap guard for a parry when the incoming windup has this little time left. */
const PARRY_TAP_LEAD = 0.12;
const PLAN_TIMEOUT = 1.4;
/** Same punch seen this many times in a row: the AI reads it and reacts much faster. */
const READ_REPEATS = 2;
const READ_DELAY_MULT = 0.35;
/** Forget the foe's last punch after this long without seeing it again. */
const READ_MEMORY = 1.6;

interface AttackPlan {
  kinds: PunchKind[];
  age: number;
}

/**
 * AI boxer driven by a ChallengerProfile. Uses the same raw inputs as the player
 * (slip + jab = hook, guard + straight = uppercut), reacts to windups only after
 * its reaction delay, can time parries, throws combo strings, and punishes turtling.
 */
export class BoxerBrain {
  private seed: number;
  private readonly positioning = new Positioning();
  private attackCooldown = 0.75;
  private guardHoldTimer = 0;
  /** The held guard is low, set when the AI read an incoming body shot. */
  private guardLow = false;
  private retreatTimer = 0;
  private reacted = false;
  /** Already answered the foe's current haymaker charge. */
  private chargeReacted = false;
  private windupAge = 0;
  private pendingParry = false;
  private plan: AttackPlan | null = null;
  private comboQueue: PunchKind[] = [];
  private lastChallengerIndex = -1;
  private lastFoeKind: PunchKind | null = null;
  private foeRepeats = 0;
  private readMemory = 0;
  /** Hand of the AI's last punch; hooks and uppercuts alternate hands from it. */
  private charging: Hand | null = null;
  private lastHand: Hand = 'rear';

  constructor(
    seed = 1337,
    private readonly side: FighterId = 'opponent',
    private readonly profileOverride?: ChallengerProfile,
  ) {
    this.seed = seed >>> 0;
  }

  private rand(): number {
    const [s, r] = nextRand(this.seed);
    this.seed = s;
    return r;
  }

  private reset(): void {
    this.positioning.reset();
    this.guardHoldTimer = 0;
    this.guardLow = false;
    this.reacted = false;
    this.chargeReacted = false;
    this.windupAge = 0;
    this.pendingParry = false;
    this.plan = null;
    this.comboQueue = [];
    this.lastFoeKind = null;
    this.foeRepeats = 0;
    this.readMemory = 0;
    this.charging = null;
    this.lastHand = 'rear';
  }

  /** Raw inputs that make the sim throw `kind`. Hooks and uppercuts come from the hand opposite the last punch. */
  private press(kind: PunchKind, input: BoxerInput): void {
    const hand: Hand = kind === 'jab' ? 'lead' : kind === 'straight' ? 'rear' : this.lastHand === 'lead' ? 'rear' : 'lead';
    input.hookMod = kind === 'hook';
    input.guardHeld = kind === 'uppercut';
    input.bodyMod = false;
    if (hand === 'lead') input.lead = true;
    else input.rear = true;
    this.lastHand = hand;
  }

  private pickKind(prof: ChallengerProfile, foe: FighterState): PunchKind {
    const turtle = foe.guardHeldTime > TURTLE_TIME;
    const upper = prof.uppercutRatio + (turtle ? 0.35 : 0);
    const hook = prof.hookRatio + (turtle ? 0.2 : 0);
    const r = this.rand();
    if (r < upper) return 'uppercut';
    if (r < upper + hook) return 'hook';
    if (r < upper + hook + prof.straightRatio) return 'straight';
    return 'jab';
  }

  decide(state: StreetBoxingState, dt: number): BoxerInput {
    if (state.phase !== 'fighting' || state.over) {
      this.reset();
      return IDLE_BOXER_INPUT;
    }

    if (state.challengerIndex !== this.lastChallengerIndex) {
      this.lastChallengerIndex = state.challengerIndex;
      this.attackCooldown = 0.7;
      this.retreatTimer = 0;
      this.reset();
    }

    const me = this.side === 'opponent' ? state.opponent : state.player;
    const foe = this.side === 'opponent' ? state.player : state.opponent;
    const prof = this.profileOverride ?? state.challenger;
    const dist = distance(me.pos, foe.pos);
    const input: BoxerInput = { ...IDLE_BOXER_INPUT };

    if (me.down || me.staggerTimer > 0) {
      this.reset();
      return input;
    }

    const circle = this.positioning.decide(me, foe, prof.reactionDelay, dt, () => this.rand());
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.guardHoldTimer = Math.max(0, this.guardHoldTimer - dt);
    this.retreatTimer = Math.max(0, this.retreatTimer - dt);
    input.guardHeld = this.guardHoldTimer > 0;
    input.bodyMod = input.guardHeld && this.guardLow;

    if (this.charging && me.attack?.hand === this.charging &&
        (me.attack.phase === 'windup' || me.attack.phase === 'charge')) {
      input.leadHeld = this.charging === 'lead';
      input.rearHeld = this.charging === 'rear';
      return input;
    }
    this.charging = null;

    // 1. React to an incoming windup, but only after the reaction delay.
    const foeAtk = foe.attack;
    const foeWinding = foeAtk !== null && (foeAtk.phase === 'windup' || foeAtk.phase === 'charge');
    this.readMemory = Math.max(0, this.readMemory - dt);
    if (this.readMemory <= 0) this.foeRepeats = 0;
    if (!foeWinding) {
      this.reacted = false;
      this.chargeReacted = false;
      this.windupAge = 0;
      this.pendingParry = false;
    } else if (foeAtk.phase === 'charge') {
      // A haymaker is loading: its release time is unknown, so no parry. Break it with a jab, or cover up / back off.
      this.pendingParry = false;
      if (!this.chargeReacted) {
        this.chargeReacted = true;
        const roll = this.rand();
        if (dist <= PUNCH_SPEC.jab.reach && me.attack === null && me.dazeTimer <= 0 && roll < 0.3 + prof.aggression * 0.4) {
          this.press('jab', input);
          return input;
        }
        if (roll < 0.3 + prof.aggression * 0.4 + prof.guardChance) {
          this.guardHoldTimer = foeAtk.timer + 0.2;
          this.guardLow = foeAtk.target === 'body';
          input.guardHeld = true;
          input.bodyMod = this.guardLow;
        } else {
          this.retreatTimer = foeAtk.timer + 0.3;
        }
      }
    } else {
      if (this.windupAge === 0) {
        // New windup: count repeats of the same punch so spam gets read.
        this.foeRepeats = foeAtk.kind === this.lastFoeKind && this.foeRepeats > 0 ? this.foeRepeats + 1 : 1;
        this.lastFoeKind = foeAtk.kind;
        this.readMemory = READ_MEMORY;
      }
      this.windupAge += dt;
      const delay = prof.reactionDelay * (this.foeRepeats > READ_REPEATS ? READ_DELAY_MULT : 1);
      if (!this.reacted && this.windupAge >= delay && dist <= PUNCH_SPEC[foeAtk.kind].reach + 0.25) {
        this.reacted = true;
        const roll = this.rand();
        const canSlip = me.slipCooldown <= 0 && me.stamina >= SLIP_STAMINA_COST + 4 && me.attack === null;
        const slippable = foeAtk.kind === 'straight' || foeAtk.kind === 'hook' || (foeAtk.kind === 'jab' && dist > PUNCH_SPEC.jab.slipReach + 0.1);
        if (roll < prof.parryChance && me.dazeTimer <= 0) {
          this.pendingParry = true;
          this.guardHoldTimer = 0;
          input.guardHeld = false;
        } else if (slippable && canSlip && roll < prof.parryChance + prof.slipChance) {
          input.slip = foeAtk.kind === 'hook' ? ((-foeAtk.side || 1) as Side) : this.rand() < 0.5 ? -1 : 1;
          input.guardHeld = false;
          this.guardHoldTimer = 0;
        } else if (foeAtk.kind === 'uppercut' && dist <= PUNCH_SPEC.jab.reach && me.attack === null && roll < 0.5 + prof.aggression * 0.3) {
          this.press('jab', input); // interrupt the slow uppercut
        } else if (roll < prof.parryChance + prof.slipChance + prof.guardChance) {
          this.guardHoldTimer = 0.36 + this.rand() * 0.22;
          this.guardLow = foeAtk.target === 'body';
          input.guardHeld = true;
          input.bodyMod = this.guardLow;
        }
      }
      if (this.pendingParry && foeAtk.timer <= PARRY_TAP_LEAD) {
        this.pendingParry = false;
        input.guardHeld = true; // single-tick tap: rising edge opens the parry window
        this.guardHoldTimer = 0;
        return input;
      }
    }

    const busyDefending = input.guardHeld || input.slip !== 0 || input.lead || this.pendingParry;

    // Faster readers mix targets more often and commit to more power shots.
    const skill = Math.max(0, Math.min(1, (0.22 - prof.reactionDelay) / 0.12));
    const attack = (kind: PunchKind, single: boolean) => {
      this.press(kind, input);
      const exposedBody = foe.guarding && !foe.guardLow;
      input.bodyMod = !foe.guardLow && foe.dazeTimer <= 0 &&
        this.rand() < (exposedBody ? 0.55 : 0.12) + skill * 0.25;
      if (single && kind !== 'jab' && me.stamina >= PUNCH_SPEC[kind].staminaCost * 1.5 &&
          (foe.dazeTimer > 0 || foe.stamina < TIRED_STAMINA) && this.rand() < 0.25 + skill * 0.5) {
        this.charging = this.lastHand;
      }
    };

    // 2. Continue a combo string through the cancel window.
    if (!busyDefending && this.comboQueue.length > 0) {
      const next = this.comboQueue[0];
      const atk = me.attack;
      const sameKindWait = atk !== null && atk.kind === next && atk.timer > 0.15;
      const ready = atk === null || (atk.phase === 'recovery' && !sameKindWait);
      if (dist > PUNCH_SPEC[next].reach + 0.3) {
        this.comboQueue = [];
      } else if (ready) {
        attack(next, false);
        this.comboQueue.shift();
        return input;
      }
    }

    // 3. Punish openings: stagger, own counter window, parry whiff, dazed foe.
    const opening = foe.staggerTimer > 0.1 || me.counterTimer > 0 || foe.guardLockTimer > 0 || foe.dazeTimer > 0;
    if (!busyDefending && me.attack === null && opening && dist <= PUNCH_SPEC.straight.reach) {
      const kind: PunchKind =
        foe.dazeTimer > 0 && dist <= PUNCH_SPEC.uppercut.reach && me.stamina >= PUNCH_SPEC.uppercut.staminaCost
          ? 'uppercut'
          : me.stamina >= PUNCH_SPEC.straight.staminaCost
            ? 'straight'
            : 'jab';
      attack(kind, true);
      this.plan = null;
      this.attackCooldown = prof.cadenceMin + this.rand() * (prof.cadenceMax - prof.cadenceMin);
      return input;
    }

    // Give regeneration a chance without retreating forever at a reduced ceiling.
    if (!opening && !busyDefending && !me.attack && !me.onRopes && me.hpCeiling < me.maxHp * 0.75 &&
        me.hpCeiling - me.hp > 8 - 4 * skill) {
      input.circle = circle;
      input.forward = dist < PUNCH_SPEC.straight.reach + 0.4 ? -1 : 0;
      return input;
    }

    // 4. Plan and throw an attack (single punch or combo string).
    if (!busyDefending && me.attack === null && this.attackCooldown <= 0 && me.stamina >= 16) {
      if (!this.plan) {
        if (this.rand() < prof.aggression) {
          const combo = prof.combos.length > 0 && this.rand() < prof.comboChance;
          const kinds = combo ? [...prof.combos[Math.floor(this.rand() * prof.combos.length)]] : [this.pickKind(prof, foe)];
          this.plan = { kinds, age: 0 };
        } else {
          this.attackCooldown = 0.25;
        }
      }
      if (this.plan) {
        this.plan.age += dt;
        const first = this.plan.kinds[0];
        if (dist <= PUNCH_SPEC[first].reach - 0.12) {
          attack(first, this.plan.kinds.length === 1);
          this.comboQueue = this.plan.kinds.slice(1);
          this.plan = null;
          this.attackCooldown = prof.cadenceMin + this.rand() * (prof.cadenceMax - prof.cadenceMin);
          if ((first === 'straight' || first === 'uppercut') && this.rand() < 0.45) this.retreatTimer = 0.42;
        } else if (this.plan.age > PLAN_TIMEOUT) {
          this.plan = null;
        }
      }
    }

    // 5. Footwork.
    if (me.attack === null && me.slipTimer <= 0) {
      input.circle = circle;
      const planReach = this.plan ? PUNCH_SPEC[this.plan.kinds[0]].reach - 0.15 : Infinity;
      if (me.onRopes) {
        // Pivot along the ropes when the opponent blocks a direct step toward center.
        if (!circle && dist < prof.preferredRange) input.circle = this.lastHand === 'rear' ? 1 : -1;
        input.forward = dist < prof.preferredRange ? 0.45 : 1;
      } else if (me.stamina < 22 || this.retreatTimer > 0) input.forward = -1;
      else if (dist > Math.min(prof.preferredRange + 0.25, planReach)) input.forward = 1;
      else if (dist < prof.preferredRange - 0.35 && foe.staggerTimer <= 0 && !this.plan) input.forward = -0.7;
    }

    return input;
  }
}
