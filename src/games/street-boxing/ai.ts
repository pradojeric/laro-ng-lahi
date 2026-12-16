import { inCancelWindow } from './combat';
import { PUNCH_SPEC } from './punches';
import {
  IDLE_BOXER_INPUT,
  SLIP_STAMINA_COST,
  type BoxerInput,
  type ChallengerProfile,
  type FighterId,
  type FighterState,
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
  private attackCooldown = 0.75;
  private guardHoldTimer = 0;
  private retreatTimer = 0;
  private reacted = false;
  private windupAge = 0;
  private pendingParry = false;
  private plan: AttackPlan | null = null;
  private comboQueue: PunchKind[] = [];
  private lastChallengerIndex = -1;
  private lastFoeKind: PunchKind | null = null;
  private foeRepeats = 0;
  private readMemory = 0;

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
    this.guardHoldTimer = 0;
    this.reacted = false;
    this.windupAge = 0;
    this.pendingParry = false;
    this.plan = null;
    this.comboQueue = [];
    this.lastFoeKind = null;
    this.foeRepeats = 0;
    this.readMemory = 0;
  }

  /** Raw inputs that make the sim throw `kind`. Hooks need a slip; falls back to a jab if one isn't available. */
  private press(me: FighterState, kind: PunchKind, input: BoxerInput): void {
    if (kind === 'hook') {
      if (me.slipTimer > 0) {
        input.jab = true;
      } else if (me.slipCooldown <= 0 && me.stamina >= SLIP_STAMINA_COST + PUNCH_SPEC.hook.staminaCost * 0.5) {
        input.slip = (this.rand() < 0.5 ? -1 : 1) as Side;
        input.jab = true;
      } else {
        input.jab = true;
      }
    } else if (kind === 'uppercut') {
      input.guardHeld = true;
      input.straight = true;
    } else if (kind === 'straight') {
      input.straight = true;
    } else {
      input.jab = true;
    }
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
    const dist = Math.abs(me.pos - foe.pos);
    const input: BoxerInput = { ...IDLE_BOXER_INPUT };

    if (me.down || me.staggerTimer > 0) {
      this.reset();
      return input;
    }

    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.guardHoldTimer = Math.max(0, this.guardHoldTimer - dt);
    this.retreatTimer = Math.max(0, this.retreatTimer - dt);
    input.guardHeld = this.guardHoldTimer > 0;

    // 1. React to an incoming windup, but only after the reaction delay.
    const foeAtk = foe.attack;
    const foeWinding = foeAtk !== null && foeAtk.phase === 'windup';
    this.readMemory = Math.max(0, this.readMemory - dt);
    if (this.readMemory <= 0) this.foeRepeats = 0;
    if (!foeWinding) {
      this.reacted = false;
      this.windupAge = 0;
      this.pendingParry = false;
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
          input.jab = true; // interrupt the slow uppercut
        } else if (roll < prof.parryChance + prof.slipChance + prof.guardChance) {
          this.guardHoldTimer = 0.36 + this.rand() * 0.22;
          input.guardHeld = true;
        }
      }
      if (this.pendingParry && foeAtk.timer <= PARRY_TAP_LEAD) {
        this.pendingParry = false;
        input.guardHeld = true; // single-tick tap: rising edge opens the parry window
        this.guardHoldTimer = 0;
        return input;
      }
    }

    const busyDefending = input.guardHeld || input.slip !== 0 || input.jab || this.pendingParry;

    // 2. Continue a combo string through the cancel window.
    if (!busyDefending && this.comboQueue.length > 0) {
      const next = this.comboQueue[0];
      const atk = me.attack;
      const sameKindWait = atk !== null && atk.kind === next && atk.timer > 0.15;
      // A hook needs its slip, which only cancels early recovery.
      const ready = atk === null || (next === 'hook' ? inCancelWindow(me) : atk.phase === 'recovery' && !sameKindWait);
      if (dist > PUNCH_SPEC[next].reach + 0.3) {
        this.comboQueue = [];
      } else if (ready) {
        this.press(me, next, input);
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
      this.press(me, kind, input);
      this.plan = null;
      this.attackCooldown = prof.cadenceMin + this.rand() * (prof.cadenceMax - prof.cadenceMin);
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
          this.press(me, first, input);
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
      const planReach = this.plan ? PUNCH_SPEC[this.plan.kinds[0]].reach - 0.15 : Infinity;
      if (me.onRopes) input.forward = 1;
      else if (me.stamina < 22 || this.retreatTimer > 0) input.forward = -1;
      else if (dist > Math.min(prof.preferredRange + 0.25, planReach)) input.forward = 1;
      else if (dist < prof.preferredRange - 0.35 && foe.staggerTimer <= 0 && !this.plan) input.forward = -0.7;
    }

    return input;
  }
}
