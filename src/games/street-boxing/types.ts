import type { CharacterLook } from '../../entities/character';

export type BoxingMode = 'bout' | 'gauntlet';
export type FighterId = 'player' | 'opponent';
export type PunchKind = 'jab' | 'straight' | 'hook' | 'uppercut';
export type AttackPhase = 'windup' | 'active' | 'recovery';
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
export const RING_HALF = 4.2;
export const MIN_SPACING = 1.35;
export const START_OFFSET = 1.45;
/** Distance from the ring edge (behind a fighter) that counts as being pinned on the ropes. */
export const ROPE_ZONE = 0.45;
export const ROPE_DAMAGE_MULT = 1.15;
export const ROPE_GUARD_DRAIN_MULT = 1.25;

export const MAX_HP = 100;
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
export const GAUNTLET_ROUND_TIME = 60;
export const ROUND_BREAK_TIME = 2.0;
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
  phase: AttackPhase;
  timer: number;
  /** Windup length actually used (after tired / perk modifiers). */
  windupTime: number;
  hitResolved: boolean;
  /** True when launched during a counter window or against a staggered target. */
  counterKind: CounterKind;
  /** Hook side in world x (-1 / +1), 0 for straight-line punches. */
  side: Side;
  /** Thrown while tired: weaker damage. */
  tired: boolean;
}

export interface BufferedPunch {
  kind: PunchKind;
  side: Side;
  timer: number;
}

export interface FighterState {
  id: FighterId;
  /** Position along the 1D ring line (-RING_HALF .. +RING_HALF). Player starts positive, opponent negative. */
  pos: number;
  /** Direction toward the opponent: -1 for player, +1 for opponent. */
  facing: -1 | 1;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  staminaRegenDelay: number;
  attack: ActiveAttack | null;
  buffered: BufferedPunch | null;
  guarding: boolean;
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
  /** Last punch that landed in the chain; repeating it starts a new chain (no jab-spam scaling). */
  comboKind: PunchKind | null;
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
  // Perk modifiers (persist across rounds)
  windupMult: number;
  regenMult: number;
  counterBonus: number;
  chipMult: number;
}

export interface BoxerInput {
  /** -1 = step back, 0 = stand, +1 = step forward toward opponent. */
  forward: number;
  /** -1 = slip left, 0 = none, +1 = slip right (edge-triggered). A punch thrown during a slip becomes a hook. */
  slip: Side;
  /** Trigger jab (edge-triggered). Becomes a hook during a slip. */
  jab: boolean;
  /** Trigger straight (edge-triggered). Becomes a hook during a slip, or an uppercut while guard is held. */
  straight: boolean;
  /** Hold to guard; rising edge opens the parry window. While down, each rising edge counts as a get-up mash. */
  guardHeld: boolean;
}

export const IDLE_BOXER_INPUT: Readonly<BoxerInput> = Object.freeze({
  forward: 0,
  slip: 0,
  jab: false,
  straight: false,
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
  | { kind: 'punch'; fighter: FighterId; punch: PunchKind; counter: CounterKind; side: Side }
  | { kind: 'slip'; fighter: FighterId; dir: -1 | 1 }
  | { kind: 'slip-evade'; defender: FighterId; punch: PunchKind }
  | {
      kind: 'hit';
      attacker: FighterId;
      defender: FighterId;
      punch: PunchKind;
      damage: number;
      counter: CounterKind;
      interrupt: boolean;
      combo: number;
      onRopes: boolean;
      slippedInto: boolean;
    }
  | { kind: 'block'; attacker: FighterId; defender: FighterId; punch: PunchKind; chip: number; guardBreak: boolean }
  | { kind: 'parry'; defender: FighterId; attacker: FighterId; punch: PunchKind }
  | { kind: 'parry-whiff'; fighter: FighterId }
  | { kind: 'dazed'; fighter: FighterId }
  | { kind: 'knockdown'; defender: FighterId; attacker: FighterId; ko: boolean }
  | { kind: 'count'; fighter: FighterId; count: number }
  | { kind: 'getup'; fighter: FighterId; hp: number }
  | { kind: 'round-end'; round: number; nextRound: number }
  | { kind: 'challenger-defeated'; challengerIndex: number; nextName: string }
  | { kind: 'perk-offer'; perks: PerkId[] }
  | { kind: 'perk-chosen'; perk: PerkId }
  | { kind: 'bell' };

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
  won: boolean;
  winReason: 'ko' | 'tko' | 'decision' | 'gauntlet-clear' | 'defeated' | 'time-loss' | null;
  over: boolean;
}
