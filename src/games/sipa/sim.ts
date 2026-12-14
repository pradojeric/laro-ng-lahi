import { IDLE_INPUT, type InputCommand, type Vec2 } from '../../core/types';
import { add, clamp, copy, directionTo, distance, length, normalize, scale, sub } from '../../core/vec2';
import {
  aimedVelocity, kickWindowOf, SHUTTLE, stepShuttleAir, type Bounds, type KickTier, type Shuttle,
} from './shuttle';
import { createStamina, stepStamina, type Stamina } from '../../core/stamina';
import { ramp, starsFor, type StarThresholds } from '../../core/scoring';

export {
  flightTimeFor, kickWindowOf, predictLanding, type Bounds, type KickTier, type KickWindow,
} from './shuttle';

export const PLAYER_ID = 'player';
export const AI_ID = 'ai';

/** Freestyle barangay court dimensions (centered at origin). */
export const COURT: Readonly<Bounds> = { halfWidth: 6.5, halfDepth: 7.5 };

/** 1v1 Duel street (kalye): long and narrow, houses on both sides, walls at both ends. */
export const STREET: Readonly<Bounds> = { halfWidth: 5, halfDepth: 12 };

/** Play area for a mode. */
export function boundsFor(mode: SipaMode): Readonly<Bounds> {
  return mode === 'duel' ? STREET : COURT;
}

export const TUNING = {
  ...SHUTTLE,
  playerSpeed: 5.0,
  aiBaseSpeed: 4.3,
  aiMaxSpeed: 5.4,
  sprintMultiplier: 1.35,
  /** Horizontal reach from actor center to the sipa. */
  kickRadius: 1.25,
  kickCooldown: 0.24,
  /** Brief input buffer so pressing kick a split-second before the sipa enters range feels responsive. */
  kickBuffer: 0.09,
  soloGoodVy: 6.8,
  soloSweetVy: 7.25,
  duelKicksPerSide: 2,
  duelSetGoodVy: 6.2,
  duelSetSweetVy: 6.55,
  duelGoodVy: 7.45,
  duelSweetVy: 6.55,
  /** Horizontal distance of a free-aim pass (2nd kick) in the street duel. */
  duelPassGoodDist: 5.0,
  duelPassSweetDist: 6.5,
  /** Body radius for player-vs-rival collision. */
  bodyRadius: 0.45,
  serveDelay: 0.72,
  serveTossVy: 6.1,
  soloLives: 3,
  soloTime: 90,
  duelTarget: 5,
  duelTime: 120,
} as const;

/** Score thresholds for 1, 2, 3 stars in Freestyle mode. */
export const FREESTYLE_STAR_THRESHOLDS: StarThresholds = [18, 42, 75];
/** Score thresholds for 1, 2, 3 stars in 1v1 Duel (5 + win margin). */
export const DUEL_STAR_THRESHOLDS: StarThresholds = [5, 7, 9];
export const MAX_LEVEL = 5;

export type SipaMode = 'freestyle' | 'duel';

export interface SipaActor {
  id: string;
  side: 'player' | 'ai';
  pos: Vec2;
  vel: Vec2;
  stamina: Stamina;
  sprinting: boolean;
  kickHeld: boolean;
  kickBuffer: number;
  kickCooldown: number;
}

export interface SipaShuttle extends Shuttle {  /** Who last kicked (or served) the sipa. */
  lastTouch: string | null;
  /** Visual/gameplay cue: true when launched by a sweet-spot kick. */
  sweetShot: boolean;
  /** Countdown before a serve toss pops into the air. */
  serveTimer: number;
  /** Who is receiving the current serve toss. */
  serveTo: 'player' | 'ai';
  /** Number of kicks in the current rally (duel) or streak (freestyle). */
  rallyHits: number;
  /** In 1v1 duel: whose turn it is (only they may kick; a drop on their turn loses them the point). */
  possessionSide: 'player' | 'ai';
  /** In 1v1 duel: kicks done this turn (0 = needs set, 1 = ready to pass). */
  sideTouches: number;
}

export interface SipaState {
  mode: SipaMode;
  player: SipaActor;
  ai: SipaActor | null;
  sipa: SipaShuttle;
  /** Current horizontal wind acceleration (m/s^2). */
  wind: Vec2;
  windTimer: number;
  /** Freestyle stats. */
  score: number;
  streak: number;
  bestStreak: number;
  sweetKicks: number;
  totalKicks: number;
  lives: number;
  /** 1v1 Duel stats. */
  playerPoints: number;
  aiPoints: number;
  /** Difficulty level 0..MAX_LEVEL. */
  level: number;
  timeLeft: number;
  over: boolean;
  won: boolean;
  /** Deterministic LCG state. */
  rngState: number;
}

export type SipaEvent =
  | { kind: 'serve'; side: 'player' | 'ai'; pos: Vec2 }
  | {
    kind: 'kick';
    by: string;
    tier: KickTier;
    streak: number;
    points: number;
    pos: Vec2;
    duelAction?: 'set' | 'return';
    touchNumber?: number;
  }
  | { kind: 'whiff'; by: string }
  | { kind: 'drop'; side: 'player' | 'ai'; pos: Vec2 }
  | { kind: 'point'; winner: 'player' | 'ai'; playerPoints: number; aiPoints: number }
  | { kind: 'gust'; wind: Vec2 }
  | { kind: 'timeUp' }
  | { kind: 'gameOver'; won: boolean };

/** Deterministic pseudo-random number in [0, 1). */
export function nextRand(s: SipaState): number {
  s.rngState = (Math.imul(1664525, s.rngState) + 1013904223) >>> 0;
  return s.rngState / 4294967296;
}

/** Streak multiplier for Freestyle scoring (1x up to 4x). */
export function streakMultiplier(streak: number): number {
  return Math.min(4, 1 + Math.floor(streak / 5));
}

/** Wind strength (m/s^2) and drift spread for a given difficulty level. */
export function windStrengthFor(level: number): number {
  return ramp(level, MAX_LEVEL, 0.25, 1.75);
}

/** Player score for leaderboard and star thresholds. */
export function sipaScore(s: Readonly<SipaState>): number {
  if (s.mode === 'freestyle') return s.score;
  const margin = Math.max(0, s.playerPoints - s.aiPoints);
  return s.playerPoints + (s.playerPoints > s.aiPoints ? margin : 0);
}

/** 0..3 stars earned so far. */
export function sipaStars(s: Readonly<SipaState>) {
  if (s.mode === 'freestyle') return starsFor(sipaScore(s), FREESTYLE_STAR_THRESHOLDS);
  return starsFor(sipaScore(s), DUEL_STAR_THRESHOLDS);
}

function newActor(id: string, side: 'player' | 'ai', pos: Vec2): SipaActor {
  return {
    id,
    side,
    pos: copy(pos),
    vel: { x: 0, z: 0 },
    stamina: createStamina(),
    sprinting: false,
    kickHeld: false,
    kickBuffer: 0,
    kickCooldown: 0,
  };
}

export function createSipaState(mode: SipaMode = 'freestyle', seed = 1337): SipaState {
  const playerStart: Vec2 = mode === 'duel' ? { x: 0, z: 4 } : { x: 0, z: 0 };
  const aiStart: Vec2 = { x: 0, z: -4 };
  const sipaStart = copy(playerStart);
  return {
    mode,
    player: newActor(PLAYER_ID, 'player', playerStart),
    ai: mode === 'duel' ? newActor(AI_ID, 'ai', aiStart) : null,
    sipa: {
      state: 'serve',
      pos: sipaStart,
      y: 0.9,
      vel: { x: 0, z: 0 },
      vy: 0,
      lastTouch: null,
      sweetShot: false,
      serveTimer: TUNING.serveDelay,
      serveTo: 'player',
      rallyHits: 0,
      possessionSide: 'player',
      sideTouches: 0,
    },
    wind: { x: 0, z: 0 },
    windTimer: 6,
    score: 0,
    streak: 0,
    bestStreak: 0,
    sweetKicks: 0,
    totalKicks: 0,
    lives: TUNING.soloLives,
    playerPoints: 0,
    aiPoints: 0,
    level: 0,
    timeLeft: mode === 'duel' ? TUNING.duelTime : TUNING.soloTime,
    over: false,
    won: false,
    rngState: seed >>> 0 || 1,
  };
}

function clampActorPos(mode: SipaMode, p: Vec2): Vec2 {
  const b = boundsFor(mode);
  const maxX = b.halfWidth - 0.35;
  const maxZ = b.halfDepth - 0.35;
  return { x: clamp(p.x, -maxX, maxX), z: clamp(p.z, -maxZ, maxZ) };
}

/** Pushes the player and rival apart so they can't overlap (each moves half the overlap). */
function separateActors(s: SipaState): void {
  const ai = s.ai;
  if (!ai) return;
  const d = sub(ai.pos, s.player.pos);
  const dist = length(d);
  const minDist = TUNING.bodyRadius * 2;
  if (dist >= minDist) return;
  const n: Vec2 = dist > 1e-6 ? scale(d, 1 / dist) : { x: 0, z: -1 };
  const push = (minDist - dist) / 2;
  s.player.pos = clampActorPos(s.mode, sub(s.player.pos, scale(n, push)));
  ai.pos = clampActorPos(s.mode, add(ai.pos, scale(n, push)));
}

function moveActor(s: SipaState, actor: SipaActor, cmd: InputCommand, dt: number): void {
  const moving = length(cmd.move) > 0.1;
  actor.sprinting = stepStamina(actor.stamina, cmd.sprint, moving, dt);
  const baseSpeed = actor.side === 'player'
    ? TUNING.playerSpeed
    : ramp(s.level, MAX_LEVEL, TUNING.aiBaseSpeed, TUNING.aiMaxSpeed);
  const speed = baseSpeed * (actor.sprinting ? TUNING.sprintMultiplier : 1);
  const dir = moving ? normalize(cmd.move) : { x: 0, z: 0 };
  actor.vel = scale(dir, speed);
  actor.pos = clampActorPos(s.mode, add(actor.pos, scale(actor.vel, dt)));
}

function updateKickInput(actor: SipaActor, cmd: InputCommand, dt: number): void {
  actor.kickCooldown = Math.max(0, actor.kickCooldown - dt);
  actor.kickBuffer = Math.max(0, actor.kickBuffer - dt);
  const pressed = cmd.action || cmd.throwHeld || cmd.dodge;
  if (pressed && !actor.kickHeld && actor.kickCooldown <= 0) {
    actor.kickBuffer = TUNING.kickBuffer;
  }
  actor.kickHeld = pressed;
}

function updateWind(s: SipaState, dt: number, events: SipaEvent[]): void {
  s.windTimer -= dt;
  if (s.windTimer > 0) return;
  s.windTimer = ramp(s.level, MAX_LEVEL, 7.5, 4.2);
  const strength = windStrengthFor(s.level);
  const angle = nextRand(s) * Math.PI * 2;
  const mag = strength * (0.45 + 0.55 * nextRand(s));
  s.wind = { x: Math.cos(angle) * mag, z: Math.sin(angle) * mag };
  if (mag >= 0.45) {
    events.push({ kind: 'gust', wind: copy(s.wind) });
  }
}

function updateServe(s: SipaState, dt: number, events: SipaEvent[]): void {
  const { sipa } = s;
  const server = sipa.serveTo === 'ai' && s.ai ? s.ai : s.player;
  sipa.serveTimer = Math.max(0, sipa.serveTimer - dt);
  // Keep the hovering serve indicator right above the server so they are lined up.
  sipa.pos = copy(server.pos);
  sipa.y = 1.05 + Math.sin(sipa.serveTimer * 8) * 0.08;
  sipa.vel = { x: 0, z: 0 };
  sipa.vy = 0;

  if (sipa.serveTimer <= 0) {
    sipa.state = 'air';
    sipa.y = 1.0;
    sipa.vy = TUNING.serveTossVy;
    sipa.vel = { x: 0, z: 0 };
    sipa.lastTouch = null;
    sipa.sweetShot = false;
    sipa.rallyHits = 0;
    sipa.possessionSide = sipa.serveTo;
    sipa.sideTouches = 0;
    events.push({ kind: 'serve', side: sipa.serveTo, pos: copy(sipa.pos) });
  }
}

function tryKick(s: SipaState, actor: SipaActor, cmd: InputCommand, events: SipaEvent[]): boolean {
  if (actor.kickBuffer <= 0 || actor.kickCooldown > 0) return false;
  const { sipa } = s;
  if (sipa.state !== 'air') return false;

  // In 1v1 duel, only the player whose turn it is can kick.
  if (s.mode === 'duel' && actor.side !== sipa.possessionSide) return false;

  const horizDist = distance(actor.pos, sipa.pos);
  const window = kickWindowOf(sipa);

  if (horizDist <= TUNING.kickRadius && (window === 'sweet' || window === 'good')) {
    const tier: KickTier = window;
    actor.kickBuffer = 0;
    actor.kickCooldown = TUNING.kickCooldown;
    launchFromKick(s, actor, cmd, tier, events);
    return true;
  }

  // Only consume as a whiff once the buffer expires so slightly-early taps still connect.
  if (actor.kickBuffer <= 0.017) {
    actor.kickBuffer = 0;
    actor.kickCooldown = TUNING.kickCooldown;
    events.push({ kind: 'whiff', by: actor.id });
  }
  return false;
}

function launchFromKick(
  s: SipaState,
  actor: SipaActor,
  cmd: InputCommand,
  tier: KickTier,
  events: SipaEvent[],
): void {
  const { sipa } = s;
  const sweet = tier === 'sweet';
  const offset = sub(sipa.pos, actor.pos);

  let duelAction: 'set' | 'return' | undefined;
  let touchNumber: number | undefined;

  if (s.mode === 'freestyle') {
    const vy = sweet ? TUNING.soloSweetVy : TUNING.soloGoodVy;
    // Slight deterministic scatter; wider on Good kicks, tighter on Sweet-Spot kicks.
    const scatterMag = sweet
      ? ramp(s.level, MAX_LEVEL, 0.25, 0.75)
      : ramp(s.level, MAX_LEVEL, 0.85, 1.85);
    const scatterAngle = nextRand(s) * Math.PI * 2;
    const scatter: Vec2 = {
      x: Math.cos(scatterAngle) * scatterMag,
      z: Math.sin(scatterAngle) * scatterMag,
    };
    // Player's movement + foot-to-sipa offset subtly steers the arc; gentle pull toward center keeps play lively.
    const steer = add(scale(cmd.move, 1.55), scale(offset, 0.95));
    const centerPull = scale(sipa.pos, -0.18);
    sipa.vel = add(add(steer, scatter), centerPull);
    sipa.vy = vy;
  } else {
    // 1v1 Duel 2-kick rule: 1st kick sets to yourself, 2nd kick passes to the rival (free aim).
    sipa.sideTouches += 1;
    touchNumber = sipa.sideTouches;
    const isSetKick = sipa.sideTouches < TUNING.duelKicksPerSide;
    duelAction = isSetKick ? 'set' : 'return';
    const b = boundsFor(s.mode);
    const maxX = b.halfWidth - 1.1;
    const maxZ = b.halfDepth - 1.1;

    if (isSetKick) {
      // Control/set kick: pops up cleanly near the kicker, nudged by the stick.
      const vy = sweet ? TUNING.duelSetSweetVy : TUNING.duelSetGoodVy;
      const jitter = sweet ? 0.35 : 0.85;
      const target: Vec2 = {
        x: clamp(sipa.pos.x + cmd.move.x * 1.45 + offset.x * 0.45 + (nextRand(s) - 0.5) * jitter, -maxX, maxX),
        z: clamp(sipa.pos.z + cmd.move.z * 1.45 + offset.z * 0.45 + (nextRand(s) - 0.5) * jitter, -maxZ, maxZ),
      };
      sipa.vel = aimedVelocity(sipa, s.wind, target, vy, sweet ? 0.75 : 0.45);
      sipa.vy = vy;
    } else {
      // Pass: goes where the stick points (toward the rival with no input), landing inside the street.
      const vy = sweet ? TUNING.duelSweetVy : TUNING.duelGoodVy;
      const rival = actor.side === 'player' ? s.ai : s.player;
      const baseDir = length(cmd.move) > 0.1
        ? normalize(cmd.move)
        : rival ? directionTo(sipa.pos, rival.pos) : { x: 0, z: actor.side === 'player' ? -1 : 1 };
      const angle = Math.atan2(baseDir.z, baseDir.x) + (nextRand(s) - 0.5) * (sweet ? 0.12 : 0.4);
      const dist = (sweet ? TUNING.duelPassSweetDist : TUNING.duelPassGoodDist) + (nextRand(s) - 0.5) * (sweet ? 0.4 : 1.2);
      const target: Vec2 = {
        x: clamp(sipa.pos.x + Math.cos(angle) * dist, -maxX, maxX),
        z: clamp(sipa.pos.z + Math.sin(angle) * dist, -maxZ, maxZ),
      };
      // Compensate partially for wind on sweet-spot kicks so skilled players feel pinpoint accuracy.
      sipa.vel = aimedVelocity(sipa, s.wind, target, vy, sweet ? 0.65 : 0.25);
      sipa.vy = vy;
      // Hand the turn to the rival with a fresh 0/2 touch count.
      sipa.possessionSide = actor.side === 'player' ? 'ai' : 'player';
      sipa.sideTouches = 0;
    }
  }

  sipa.lastTouch = actor.id;
  sipa.sweetShot = sweet;
  sipa.rallyHits += 1;

  let points = 0;
  if (actor.side === 'player') {
    s.totalKicks += 1;
    s.streak += 1;
    if (s.streak > s.bestStreak) s.bestStreak = s.streak;
    if (sweet) s.sweetKicks += 1;
    if (s.mode === 'freestyle') {
      const mult = streakMultiplier(s.streak);
      points = (sweet ? 2 : 1) * mult;
      s.score += points;
      s.level = Math.min(MAX_LEVEL, Math.floor(s.totalKicks / 6));
    }
  }

  events.push({
    kind: 'kick',
    by: actor.id,
    tier,
    streak: actor.side === 'player' ? s.streak : sipa.rallyHits,
    points,
    pos: copy(sipa.pos),
    duelAction,
    touchNumber,
  });
}

function stepSipaAir(s: SipaState, dt: number, events: SipaEvent[]): void {
  if (s.sipa.state !== 'air') return;
  if (stepShuttleAir(s.sipa, s.wind, boundsFor(s.mode), dt)) handleDrop(s, events);
}

function handleDrop(s: SipaState, events: SipaEvent[]): void {
  const { sipa } = s;
  if (s.mode === 'freestyle') {
    s.streak = 0;
    s.lives = Math.max(0, s.lives - 1);
    events.push({ kind: 'drop', side: 'player', pos: copy(sipa.pos) });
    if (s.lives <= 0) {
      sipa.state = 'dropped';
      s.over = true;
      s.won = sipaStars(s) > 0;
      events.push({ kind: 'gameOver', won: s.won });
    } else {
      sipa.state = 'serve';
      sipa.serveTo = 'player';
      sipa.serveTimer = TUNING.serveDelay;
    }
    return;
  }

  // 1v1 Duel: whoever's turn it was loses the point, wherever it landed.
  const droppedSide: 'player' | 'ai' = sipa.possessionSide;
  const winner: 'player' | 'ai' = droppedSide === 'player' ? 'ai' : 'player';
  events.push({ kind: 'drop', side: droppedSide, pos: copy(sipa.pos) });
  if (winner === 'player') {
    s.playerPoints += 1;
    s.level = Math.min(MAX_LEVEL, s.playerPoints);
  } else {
    s.aiPoints += 1;
    s.streak = 0;
  }
  events.push({ kind: 'point', winner, playerPoints: s.playerPoints, aiPoints: s.aiPoints });

  if (s.playerPoints >= TUNING.duelTarget || s.aiPoints >= TUNING.duelTarget) {
    sipa.state = 'dropped';
    s.over = true;
    s.won = s.playerPoints > s.aiPoints;
    events.push({ kind: 'gameOver', won: s.won });
  } else {
    sipa.state = 'serve';
    sipa.serveTo = droppedSide;
    sipa.possessionSide = droppedSide;
    sipa.sideTouches = 0;
    sipa.serveTimer = TUNING.serveDelay + 0.25;
  }
}

/** Advances the Sipa simulation by dt seconds. Mutates state; returns events emitted this tick. */
export function stepSipa(
  s: SipaState,
  inputs: Readonly<Record<string, InputCommand>>,
  dt: number,
): SipaEvent[] {
  const events: SipaEvent[] = [];
  if (s.over) return events;

  s.timeLeft = Math.max(0, s.timeLeft - dt);
  updateWind(s, dt, events);

  const playerCmd = inputs[PLAYER_ID] ?? IDLE_INPUT;
  moveActor(s, s.player, playerCmd, dt);
  updateKickInput(s.player, playerCmd, dt);

  const aiCmd = inputs[AI_ID] ?? IDLE_INPUT;
  if (s.ai) {
    moveActor(s, s.ai, aiCmd, dt);
    updateKickInput(s.ai, aiCmd, dt);
    separateActors(s);
  }

  if (s.sipa.state === 'serve') {
    updateServe(s, dt, events);
  } else if (s.sipa.state === 'air') {
    // Check kicks before advancing gravity so a perfectly-timed press at sweet-spot connects immediately.
    let kicked = tryKick(s, s.player, playerCmd, events);
    if (!kicked && s.ai) {
      kicked = tryKick(s, s.ai, aiCmd, events);
    }
    stepSipaAir(s, dt, events);
    // Also check kick right after physics step if buffer is still active (catches sipa crossing into window this tick).
    if (!s.over && s.sipa.state === 'air' && !kicked) {
      if (!tryKick(s, s.player, playerCmd, events) && s.ai) {
        tryKick(s, s.ai, aiCmd, events);
      }
    }
  }

  if (!s.over && s.timeLeft === 0) {
    s.over = true;
    s.won = s.mode === 'freestyle' ? sipaStars(s) > 0 : s.playerPoints > s.aiPoints;
    events.push({ kind: 'timeUp' });
    events.push({ kind: 'gameOver', won: s.won });
  }

  return events;
}
