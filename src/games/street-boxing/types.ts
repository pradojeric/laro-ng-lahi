import type { Vec2 } from '../../core/types';
import type { CharacterLook } from '../../entities/character';

export type BoxingMode = 'bout' | 'gauntlet';
export type FighterId = 'player' | 'opponent';
export type PunchKind = 'jab' | 'straight' | 'hook' | 'uppercut';
/** Lead hand throws jabs, rear hand throws straights; hooks and uppercuts come from either. */
export type Hand = 'lead' | 'rear';
/** Head shots are blocked by a high guard, body shots only by a low guard. */
export type Target = 'head' | 'body';
/** 'charge' sits between windup and active while a haymaker is being held. */
export type AttackPhase = 'windup' | 'charge' | 'active' | 'recovery';
export type CounterKind = 'none' | 'parry' | 'slip';
export type Side = -1 | 0 | 1;

export interface PunchSpec {
  windup: number;
  active: number;
  recovery: number;
  reach: number;
  /** A slipping defender further away than this evades the punch. 0 = any slip evades; >= reach = slips never evade. */
  slipReach: number;
  damage: number;
  staminaCost: number;
  /** Fraction of damage that still gets through a held guard. */
  guardChip: number;
  guardStaminaDrain: number;
  knockback: number;
  lunge: number;
  points: number;
}

// --- Ring & fighter basics ---
export const MAT_HEIGHT = 0.52;
export const RING_HALF = 4.2;
export const MIN_SPACING = 1.35;
export const START_OFFSET = 1.45;
/** Distance from the ring edge (behind a fighter) that counts as being pinned on the ropes. */
export const ROPE_ZONE = 0.45;
export const ROPE_DAMAGE_MULT = 1.15;
export const ROPE_GUARD_DRAIN_MULT = 1.25;

export const MAX_HP = 100;

// --- Health vs damage (see damage.ts) ---
/** Seconds without a clean hit before HP starts recovering toward the ceiling. */
export const HP_REGEN_DELAY = 1.5;
export const HP_REGEN_RATE = 3;
/** Fraction of each clean head shot's damage that permanently lowers the HP ceiling. */
export const HP_CEILING_LOSS = 0.35;
/** The ceiling never drops below this fraction of max HP. */
export const HP_CEILING_FLOOR = 0.25;
/** Ceiling recovered at each round break. */
export const ROUND_CEILING_HEAL = 10;
export const MAX_STAMINA = 100;
export const MOVE_SPEED = 3.6;
export const GUARD_MOVE_FACTOR = 0.45;

// --- Stamina ---
export const STAMINA_REGEN = 16;
export const STAMINA_REGEN_BACK = 22;
/** Regen pause after throwing a punch or slipping. */
export const STAMINA_REGEN_DELAY = 0.4;
/** Extra stamina (fraction of the punch cost) lost when a punch whiffs or is slipped. */
export const WHIFF_STAMINA_PENALTY = 0.5;
export const TIRED_STAMINA = 25;
export const TIRED_DAMAGE_MULT = 0.8;
export const TIRED_WINDUP_MULT = 1.15;

// --- Parry & guard ---
export const PARRY_WINDOW = 0.18;
export const PARRY_COOLDOWN = 0.45;
/** Cooldown after a parry window expires without catching a punch. */
export const PARRY_WHIFF_COOLDOWN = 0.8;
/** Guard is unavailable for this long after a tapped (released) parry whiffs. */
export const PARRY_WHIFF_GUARD_LOCK = 0.25;
export const PARRY_STAMINA_GAIN = 18;
export const PARRY_STAGGER = 0.6;
export const GUARD_BREAK_STAGGER = 0.75;

// --- Flash knockdowns ---
/** A counter, an interrupt or a haymaker that lands clean on a fighter below this fraction of max HP drops them at once. */
export const FLASH_KO_HP_FRAC = 0.2;

// --- Haymakers ---
/** Longest a haymaker can be held; it fires on its own when this runs out. */
export const HAYMAKER_MAX_CHARGE = 0.45;
/** Charge held shorter than this releases as a normal punch. */
export const HAYMAKER_MIN_CHARGE = 0.12;
/** At full charge: damage, guard drain and knockback bonuses, extra stamina (fraction of the punch cost) and extra recovery. */
export const HAYMAKER_DAMAGE_BONUS = 0.8;
export const HAYMAKER_GUARD_DRAIN_BONUS = 0.6;
export const HAYMAKER_KNOCKBACK_BONUS = 0.5;
export const HAYMAKER_EXTRA_STAMINA = 0.5;
export const HAYMAKER_EXTRA_RECOVERY = 0.25;
export const HAYMAKER_POINTS_BONUS = 40;

// --- Body shots ---
/** Body shots deal this fraction of a punch's head damage to HP... */
export const BODY_DAMAGE_MULT = 0.7;
/** ...drain this many times the punch's base damage from the target's stamina... */
export const BODY_STAMINA_DRAIN_MULT = 1.6;
/** ...and permanently lower its max stamina (for this fight) by this many times base damage. */
export const BODY_MAX_STAMINA_LOSS_MULT = 0.35;
/** Body work never takes max stamina below this. */
export const MIN_MAX_STAMINA = 50;

// --- Slip & counters ---
export const SLIP_DURATION = 0.32;
export const SLIP_COOLDOWN = 0.48;
export const SLIP_STAMINA_COST = 12;
export const SLIP_COUNTER_WINDOW = 0.5;
export const PARRY_COUNTER_WINDOW = 0.85;
export const PARRY_COUNTER_MULT = 1.5;
export const SLIP_COUNTER_MULT = 1.35;
export const INTERRUPT_MULT = 1.2;
/** Slipping toward the side a hook comes from. */
export const SLIP_INTO_HOOK_MULT = 1.25;

// --- Input buffer, combos & daze ---
export const INPUT_BUFFER = 0.18;
/** Fraction of a punch's recovery (from its start) during which a different punch may cancel it. */
export const CANCEL_FRACTION = 0.6;
/** Time after a landed punch in which the next landed punch continues the combo. */
export const COMBO_WINDOW = 0.9;
export const COMBO_DAMAGE_STEP = 0.08;
export const COMBO_POINTS_STEP = 10;
export const COMBO_CAP = 4;
export const DAZE_HITS = 3;
export const DAZE_HIT_WINDOW = 1.6;
export const DAZE_DURATION = 0.9;
export const DAZE_IMMUNITY = 2.5;
export const DAZE_MOVE_FACTOR = 0.5;

// --- Match flow ---
export const BOUT_ROUNDS = 3;
export const BOUT_ROUND_TIME = 45;
/** Each gauntlet challenger is a short fight of its own, judged on the cards. */
export const GAUNTLET_ROUNDS = 2;
export const GAUNTLET_ROUND_TIME = 40;
/** Long enough to read the round's scorecard. */
export const ROUND_BREAK_TIME = 3.5;
export const NEXT_CHALLENGER_TIME = 2.3;
export const PERK_CHOICE_TIME = 8;
export const GAUNTLET_HEAL = 35;
export const ROUND_HEAL = 25;

// --- Knockdowns ---
/** Real-time length of the referee's 10-count. */
export const KNOCKDOWN_COUNT_TIME = 8;
/** Earliest a downed fighter can rise, so the knockdown reads. */
export const KNOCKDOWN_MIN_DOWN = 1.2;
/** Mash presses the player needs to rise, per knockdown taken (1st, 2nd, 3rd+). */
export const GETUP_MASHES = [10, 16, 24] as const;
/** HP fraction restored on rising, per knockdown taken. */
export const GETUP_HP = [0.4, 0.3, 0.2] as const;
/** Seconds into the count when the AI rises, per knockdown taken. */
export const AI_GETUP_TIMES = [2.0, 3.2, 4.4] as const;
/** Knockdowns that end the fight: total in the bout (or gauntlet run), or within one round. */
export const KNOCKDOWNS_FOR_TKO = 3;
export const ROUND_KNOCKDOWNS_FOR_TKO = 2;

export type PerkId = 'iron-chin' | 'quick-hands' | 'second-wind' | 'counter-puncher' | 'thick-gloves' | 'hometown-crowd';

export interface PerkSpec {
  id: PerkId;
  label: string;
  hint: string;
}

export interface ChallengerProfile {
  name: string;
  nickname: string;
  maxHp: number;
  gloveColor: number;
  look: CharacterLook;
  /** AI tuning: higher = more willing to attack when an opening is in range. */
  aggression: number;
  guardChance: number;
  slipChance: number;
  /** Chance to time a parry instead of guarding/slipping, rolled per reaction. */
  parryChance: number;
  /** Seconds before the AI notices a punch windup. */
  reactionDelay: number;
  straightRatio: number;
  hookRatio: number;
  uppercutRatio: number;
  /** Chance an attack is a combo string instead of a single punch. */
  comboChance: number;
  combos: PunchKind[][];
  cadenceMin: number;
  cadenceMax: number;
  preferredRange: number;
}

export interface ActiveAttack {
  kind: PunchKind;
  hand: Hand;
  target: Target;
  phase: AttackPhase;
  /** Time left in the phase. In 'charge', time left before the haymaker fires on its own. */
  timer: number;
  /** Windup length actually used (after tired / perk modifiers). */
  windupTime: number;
  hitResolved: boolean;
  /** True when launched during a counter window or against a staggered target. */
  counterKind: CounterKind;
  /** Hook side relative to the camera (-1 / +1), set by the throwing hand; 0 for straight-line punches. */
  side: Side;
  /** Thrown while tired: weaker damage. */
  tired: boolean;
  /** Haymaker charge 0..1 (0 = a normal punch). */
  charge: number;
  /** Recovery length actually used (longer after a haymaker). */
  recoveryTime: number;
}

export interface BufferedPunch {
  kind: PunchKind;
  hand: Hand;
  target: Target;
  timer: number;
}

export interface FighterState {
  id: FighterId;
  /** Ground position relative to the center of the ring. */
  pos: Vec2;
  /** Stance sign relative to the broadcast view, independent of world yaw. */
  facing: -1 | 1;
  hp: number;
  maxHp: number;
  /** Highest HP can recover to; worn down by clean head shots (damage.ts). */
  hpCeiling: number;
  /** Seconds since the last clean hit taken; HP recovers once this passes HP_REGEN_DELAY. */
  sinceHit: number;
  stamina: number;
  maxStamina: number;
  staminaRegenDelay: number;
  attack: ActiveAttack | null;
  buffered: BufferedPunch | null;
  guarding: boolean;
  /** Guard is held low (blocks body shots, not head shots). */
  guardLow: boolean;
  wasGuardHeld: boolean;
  /** Seconds the guard input has been held continuously. */
  guardHeldTime: number;
  guardLockTimer: number;
  parryTimer: number;
  parryCooldown: number;
  slipDir: Side;
  slipTimer: number;
  slipCooldown: number;
  staggerTimer: number;
  hurtTimer: number;
  counterTimer: number;
  counterKind: CounterKind;
  /** Landed punches in the current combo chain. */
  comboCount: number;
  /** Last punch (kind + hand) that landed in the chain; repeating it starts a new chain (no jab-spam scaling). */
  comboKind: PunchKind | null;
  comboHand: Hand | null;
  comboTimer: number;
  /** Clean hits taken in the current daze window. */
  hitStreak: number;
  hitStreakTimer: number;
  dazeTimer: number;
  dazeImmunity: number;
  onRopes: boolean;
  knockdownsTaken: number;
  roundKnockdowns: number;
  down: boolean;
  /** Last horizontal movement input (-1 back, 0 idle, +1 forward). */
  moveDir: number;
  /** Punch buttons currently held, for haymaker charging. */
  leadHeld: boolean;
  rearHeld: boolean;
  // Perk modifiers (persist across rounds)
  windupMult: number;
  regenMult: number;
  counterBonus: number;
  chipMult: number;
}

export interface BoxerInput {
  /** -1 = step back, 0 = stand, +1 = step forward toward opponent. */
  forward: number;
  /** -1 away from the camera, +1 toward it. */
  circle: number;
  /** -1 = slip away, 0 = none, +1 = slip toward camera (edge-triggered). A punch thrown during a slip becomes a hook. */
  slip: Side;
  /** Lead-hand punch (edge-triggered): jab, or a lead hook / uppercut with a modifier. */
  lead: boolean;
  /** Rear-hand punch (edge-triggered): straight, or a rear hook / uppercut with a modifier. */
  rear: boolean;
  /** Held: punches become hooks from the throwing hand's side. */
  hookMod: boolean;
  /** Held: punches go to the body, and a held guard drops low. */
  bodyMod: boolean;
  /** Punch buttons held down. Holding one past the end of a windup charges a haymaker (not jabs). */
  leadHeld: boolean;
  rearHeld: boolean;
  /** Hold to guard; rising edge opens the parry window. Punches thrown while held become uppercuts. While down, each rising edge counts as a get-up mash. */
  guardHeld: boolean;
}

export const IDLE_BOXER_INPUT: Readonly<BoxerInput> = Object.freeze({
  forward: 0,
  circle: 0,
  slip: 0,
  lead: false,
  rear: false,
  hookMod: false,
  bodyMod: false,
  leadHeld: false,
  rearHeld: false,
  guardHeld: false,
});

export type BoxingPhase = 'fighting' | 'knockdown' | 'round-break' | 'next-challenger' | 'perk-choice' | 'over';

export interface KnockdownState {
  who: FighterId;
  elapsed: number;
  mashes: number;
  required: number;
  /** Seconds into the count when the AI rises (AI only). */
  aiGetUpAt: number;
  lastCount: number;
}

export type BoxingEvent =
  | { kind: 'punch'; fighter: FighterId; punch: PunchKind; hand: Hand; target: Target; counter: CounterKind; side: Side }
  | { kind: 'slip'; fighter: FighterId; dir: -1 | 1 }
  | { kind: 'slip-evade'; defender: FighterId; punch: PunchKind }
  | {
      kind: 'hit';
      attacker: FighterId;
      defender: FighterId;
      punch: PunchKind;
      target: Target;
      damage: number;
      /** Stamina drained by a body shot (0 for head shots). */
      staminaDrain: number;
      counter: CounterKind;
      interrupt: boolean;
      /** Haymaker charge 0..1 of the landing punch. */
      charge: number;
      combo: number;
      onRopes: boolean;
      slippedInto: boolean;
    }
  | { kind: 'block'; attacker: FighterId; defender: FighterId; punch: PunchKind; target: Target; chip: number; guardBreak: boolean; charge: number }
  | { kind: 'haymaker-charge'; fighter: FighterId; punch: PunchKind }
  | { kind: 'parry'; defender: FighterId; attacker: FighterId; punch: PunchKind }
  | { kind: 'parry-whiff'; fighter: FighterId }
  | { kind: 'dazed'; fighter: FighterId }
  /** flash: dropped by a counter, interrupt or haymaker while hurt, before HP ran out. */
  | { kind: 'knockdown'; defender: FighterId; attacker: FighterId; ko: boolean; flash: boolean }
  | { kind: 'count'; fighter: FighterId; count: number }
  | { kind: 'getup'; fighter: FighterId; hp: number }
  | { kind: 'round-end'; round: number; nextRound: number; card: RoundCard }
  /** The last round's card and the decision, when a fight goes the distance. */
  | { kind: 'decision'; card: RoundCard; decision: Decision }
  | { kind: 'challenger-defeated'; challengerIndex: number; nextName: string; byDecision: boolean }
  | { kind: 'perk-offer'; perks: PerkId[] }
  | { kind: 'perk-chosen'; perk: PerkId }
  | { kind: 'bell' };

/** What a fighter did in the current round, for the judges. */
export interface RoundStats {
  cleanHits: number;
  /** Clean non-jab hits, counters and haymakers. */
  powerHits: number;
  bodyHits: number;
  /** Seconds spent pressing forward or holding the other fighter on the ropes. */
  control: number;
  /** Fight points when the round began (round points = now - this). */
  pointsAtStart: number;
}

/** One round on the three judges' cards: [player, opponent] per judge. */
export interface RoundCard {
  round: number;
  scores: [number, number][];
}

export type DecisionKind = 'unanimous' | 'split' | 'majority' | 'draw';

export interface Decision {
  kind: DecisionKind;
  /** null on a draw. */
  winner: FighterId | null;
  /** Each judge's total: [player, opponent]. */
  totals: [number, number][];
}

export interface StreetBoxingState {
  mode: BoxingMode;
  phase: BoxingPhase;
  phaseTimer: number;
  round: number;
  maxRounds: number;
  timeLeft: number;
  challengerIndex: number;
  challenger: ChallengerProfile;
  player: FighterState;
  opponent: FighterState;
  knockdown: KnockdownState | null;
  /** Bout points for decision & player score. */
  playerPoints: number;
  opponentPoints: number;
  /** Points within the current gauntlet bout (decides gauntlet time-ups). */
  boutPlayerPoints: number;
  boutOpponentPoints: number;
  jabsLanded: number;
  straightsLanded: number;
  hooksLanded: number;
  uppercutsLanded: number;
  bestCombo: number;
  parries: number;
  slipCounters: number;
  guardBreaks: number;
  knockdownsScored: number;
  challengersDefeated: number;
  perks: PerkId[];
  perkOffer: PerkId[];
  rngSeed: number;
  /** Judges' data for the current fight (a gauntlet challenger is a fight of its own). */
  roundStats: { player: RoundStats; opponent: RoundStats };
  cards: RoundCard[];
  /** Set when the last fight went to the cards. */
  decision: Decision | null;
  won: boolean;
  winReason: 'ko' | 'tko' | 'decision' | 'draw' | 'gauntlet-clear' | 'defeated' | 'time-loss' | null;
  over: boolean;
}
