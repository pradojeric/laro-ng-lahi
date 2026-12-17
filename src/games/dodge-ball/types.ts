import type { InputCommand, Vec2 } from '../../core/types';

export const COURT = {
  halfW: 7.5,
  halfD: 10.5,
  northLineZ: -8.5,
  southLineZ: 8.5,
  dodgerHalfW: 6.5,
  dodgerHalfD: 6.0,
  throwerMinZ: 8.5,
  throwerMaxZ: 9.8,
} as const;

export const ROUND_SECONDS = 60;
export const DODGER_LIVES = 3;
export const DODGER_RADIUS = 0.5;
export const THROWER_RADIUS = 0.52;
export const BALL_RADIUS = 0.34;
export const DODGER_SPEED = 5.4;
export const THROWER_SPEED = 6.2;
export const INVULN_SECONDS = 1.15;

export const PLAYER_DODGER_ID = 'player-dodger';
export const SOUTH_THROWER_ID = 'south-thrower';
export const NORTH_THROWER_ID = 'north-thrower';

export type DodgeBallRole = 'dodger' | 'thrower';
export type ThrowKind = 'high' | 'low' | 'fast';
export type EvasionKind = 'none' | 'duck' | 'jump' | 'dash' | 'catch';
export type ActionSlot = 'slot1' | 'slot2' | 'slot3' | 'slot4';

export interface DodgeBallInput extends InputCommand {
  charge?: number;
  trigger?: ActionSlot | null;
}

export const EVASION_SPEC = {
  catch: { duration: 0.42, cooldown: 1.5 },
  duck: { duration: 0.5, cooldown: 0.85, speedMul: 0.55 },
  jump: { duration: 0.52, cooldown: 0.9, maxHeight: 1.35 },
  dash: { duration: 0.26, cooldown: 1.35, speed: 13.8 },
} as const;

export const THROW_SPEC: Record<ThrowKind, { windup: number; speed: number; y: number; cooldown: number }> = {
  high: { windup: 0.38, speed: 12.4, y: 1.18, cooldown: 0.45 },
  low: { windup: 0.38, speed: 13.0, y: 0.26, cooldown: 0.45 },
  fast: { windup: 0.46, speed: 18.8, y: 0.72, cooldown: 1.75 },
};

export interface Dodger {
  id: string;
  isPlayer: boolean;
  pos: Vec2;
  facing: Vec2;
  lives: number;
  out: boolean;
  invuln: number;
  evasion: EvasionKind;
  evasionTimer: number;
  evasionDuration: number;
  dashDir: Vec2;
  /** Vertical offset above ground (used during Jump). */
  y: number;
  cooldowns: { duck: number; jump: number; catch: number; dash: number };
}

export interface Thrower {
  id: string;
  side: 'north' | 'south';
  isPlayer: boolean;
  pos: Vec2;
  facing: Vec2;
  cooldowns: { high: number; low: number; fast: number };
}

export interface BallState {
  power: number;
  serial: number;
  phase: 'held' | 'winding' | 'flying' | 'returning';
  holderId: string | null;
  fromId: string | null;
  targetThrowerId: string | null;
  pos: Vec2;
  vel: Vec2;
  y: number;
  kind: ThrowKind;
  windupTimer: number;
  windupDuration: number;
  aimDir: Vec2;
  returnTimer: number;
  dodgedBy: string[];
}

export type DodgeBallEvent =
  | { kind: 'evade'; dodgerId: string; move: Exclude<EvasionKind, 'none'>; pos: Vec2 }
  | { kind: 'windup'; throwerId: string; throwKind: ThrowKind; pos: Vec2 }
  | { kind: 'throw'; throwerId: string; throwKind: ThrowKind; pos: Vec2 }
  | { kind: 'dodged'; dodgerId: string; move: Exclude<EvasionKind, 'none'>; throwKind: ThrowKind; pos: Vec2 }
  | { kind: 'hit'; dodgerId: string; throwerId: string; throwKind: ThrowKind; remainingLives: number; pos: Vec2 }
  | { kind: 'eliminated'; dodgerId: string; pos: Vec2 }
  | { kind: 'save'; revived: boolean; pos: Vec2 }
  | { kind: 'caught'; throwerId: string; pos: Vec2 };

export interface DodgeBallState {
  eliminated: string[];
  playerRole: DodgeBallRole;
  timeLeft: number;
  elapsed: number;
  over: boolean;
  won: boolean;
  dodgers: Dodger[];
  throwers: Thrower[];
  ball: BallState;
  /** Clean evasions by the player (Dodger mode). */
  cleanDodges: number;
  dodgeStreak: number;
  bestStreak: number;
  /** Hits landed by the thrower team (Thrower mode). */
  hitsLanded: number;
  eliminations: number;
}
