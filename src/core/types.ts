import type { Stars } from './scoring';

/** A point or direction on the ground plane (three.js x/z axes). */
export interface Vec2 {
  x: number;
  z: number;
}

/**
 * Everything a participant can do in one simulation tick.
 * Keyboard, AI and (later) network peers all produce this same shape,
 * so game simulations never know where their inputs come from.
 */
export interface InputCommand {
  /** Ground-plane direction, length 0..1. */
  move: Vec2;
  /** Primary action (E / Space) held. */
  action: boolean;
  /** Throw button (left mouse) held. */
  throwHeld: boolean;
  /** Ground point being aimed at, if any. */
  aim: Vec2 | null;
  /** Sprint (Shift) held. Costs stamina. */
  sprint: boolean;
  /** Dodge / roll (Space) held. Sims act on the press edge, like throwHeld. */
  dodge: boolean;
}

export const IDLE_INPUT: Readonly<InputCommand> = Object.freeze({
  move: Object.freeze({ x: 0, z: 0 }),
  action: false,
  throwHeld: false,
  aim: null,
  sprint: false,
  dodge: false,
});

export type GameId = 'patintero' | 'tumbang-preso' | 'taguan' | 'agawan-base' | 'sipa' | 'sipa-ball' | 'dodge-ball' | 'street-boxing';

/**
 * Which mode the player picks: the game's usual role, the "it" (guard, taya, seeker),
 * or a free-for-all rumble (only games whose catalog entry offers one).
 */
export type Role = 'standard' | 'it' | 'rumble';

export interface GameResult {
  gameId: GameId;
  role: Role;
  won: boolean;
  headline: string;
  lines: string[];
  /** Single-player score compared against the saved best. */
  score: number;
  stars: Stars;
}
