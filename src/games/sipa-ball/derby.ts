import { IDLE_INPUT, type InputCommand, type Vec2 } from '../../core/types.js';
import { clamp, copy, directionTo, length } from '../../core/vec2.js';
import { starsFor, type Stars, type StarThresholds } from '../../core/scoring.js';
import {
  CENTER_FIELD_DIR,
  DIAMOND,
  HOME,
  MOUND,
  aimAngleToDir,
  distFromHome,
  isFairPoint,
  sprayAngleOf,
} from './diamond.js';
import {
  createBall,
  holdBall,
  isPitchPastPlate,
  kickTimingTier,
  launchKick,
  launchPitch,
  stepBall,
  type BallState,
  type KickTiming,
} from './ball.js';
import { pitchTargetForOffset } from './ai.js';

export const KANTO_DISTANCE = 26;
export const BUBONG_DISTANCE = 30;
export const DERBY_MAX_OUTS = 10;
export const DERBY_GOLDEN_INTERVAL = 5;
export const DERBY_STAR_THRESHOLDS: StarThresholds = [120, 260, 420];

export type DerbyPhase = 'ready' | 'pitch' | 'flight' | 'result' | 'over';
export type DerbyHrTier = 'fence' | 'kanto' | 'bubong';

export interface DerbyZoneResult {
  tier: DerbyHrTier;
  label: string;
  basePoints: number;
}

export interface DerbyState {
  phase: DerbyPhase;
  score: number;
  homeRuns: number;
  streak: number;
  bestStreak: number;
  longestHr: number;
  outsLeft: number;
  strikes: number;
  pitchCount: number;
  /** True when the current/upcoming pitch is a 2x Bolang Ginto. */
  isGoldenPitch: boolean;
  ball: BallState;
  pitcherPos: Vec2;
  batterPos: Vec2;
  aimDir: Vec2;
  phaseTimer: number;
  kickBtnHeld: boolean;
  over: boolean;
  won: boolean;
  rngState: number;
}

export type DerbyEvent =
  | { kind: 'pitch'; pitchNumber: number; isGolden: boolean; speed: number }
  | { kind: 'kick'; tier: KickTiming; pos: Vec2; speed: number; isGolden: boolean }
  | { kind: 'strike'; strikes: number; reason: 'swing' | 'called'; timing?: 'early' | 'late' }
  | { kind: 'foul'; pos: Vec2; strikes: number }
  | {
      kind: 'homeRun';
      tier: DerbyHrTier;
      label: string;
      distance: number;
      basePoints: number;
      multiplier: number;
      isGolden: boolean;
      points: number;
      streak: number;
    }
  | { kind: 'out'; reason: 'strikeout' | 'short'; outsLeft: number; distance?: number }
  | { kind: 'gameOver'; won: boolean; score: number; homeRuns: number; bestStreak: number };

function nextRand(s: DerbyState): number {
  s.rngState = (Math.imul(1664525, s.rngState) + 1013904223) >>> 0;
  return s.rngState / 4294967296;
}

/** Streak multiplier (x1 to x4): streak 1-2 = x1, 3-4 = x2, 5-6 = x3, 7+ = x4. */
export function derbyMultiplier(streak: number): number {
  if (streak <= 0) return 1;
  return Math.min(4, 1 + Math.floor((streak - 1) / 2));
}

/** Classifies a home-run landing distance (>= 22 m) into one of the 3 barangay tiers. */
export function derbyZoneFor(distanceMeters: number): DerbyZoneResult | null {
  if (distanceMeters < DIAMOND.fenceRadius) return null;
  if (distanceMeters >= BUBONG_DISTANCE) {
    return { tier: 'bubong', label: 'Bubong Shot!', basePoints: 35 };
  }
  if (distanceMeters >= KANTO_DISTANCE) {
    return { tier: 'kanto', label: 'Kanto Shot!', basePoints: 20 };
  }
  return { tier: 'fence', label: 'Over the Fence!', basePoints: 10 };
}

export function derbyStars(s: Readonly<DerbyState>): Stars {
  return starsFor(s.score, DERBY_STAR_THRESHOLDS);
}

export function createDerbyState(seed = 777): DerbyState {
  const s: DerbyState = {
    phase: 'ready',
    score: 0,
    homeRuns: 0,
    streak: 0,
    bestStreak: 0,
    longestHr: 0,
    outsLeft: DERBY_MAX_OUTS,
    strikes: 0,
    pitchCount: 0,
    isGoldenPitch: false,
    ball: createBall(MOUND),
    pitcherPos: copy(MOUND),
    batterPos: { x: 0.45, z: 0.45 },
    aimDir: copy(CENTER_FIELD_DIR),
    phaseTimer: 0.75,
    kickBtnHeld: false,
    over: false,
    won: false,
    rngState: seed >>> 0 || 1,
  };
  holdBall(s.ball, 'derby-pitcher', MOUND);
  return s;
}

function computeDerbyAim(cmd: InputCommand): Vec2 {
  if (cmd.aim) {
    const dir = directionTo(HOME, cmd.aim);
    const angle = clamp(sprayAngleOf(dir), -Math.PI * 0.28, Math.PI * 0.28);
    return aimAngleToDir(angle);
  }
  if (length(cmd.move) > 0.15) {
    const angle = clamp(sprayAngleOf(cmd.move), -Math.PI * 0.28, Math.PI * 0.28);
    return aimAngleToDir(angle);
  }
  return copy(CENTER_FIELD_DIR);
}

function recordDerbyOut(
  s: DerbyState,
  reason: 'strikeout' | 'short',
  events: DerbyEvent[],
  distance?: number,
): void {
  s.outsLeft = Math.max(0, s.outsLeft - 1);
  s.streak = 0;
  s.strikes = 0;
  events.push({ kind: 'out', reason, outsLeft: s.outsLeft, distance });
  if (s.outsLeft <= 0) {
    s.phase = 'over';
    s.over = true;
    s.won = derbyStars(s) > 0;
    s.ball.mode = 'dead';
    events.push({
      kind: 'gameOver',
      won: s.won,
      score: s.score,
      homeRuns: s.homeRuns,
      bestStreak: s.bestStreak,
    });
  } else {
    s.phase = 'result';
    s.phaseTimer = 0.95;
    s.ball.mode = 'dead';
  }
}

function handleDerbyStrike(
  s: DerbyState,
  reason: 'early' | 'late' | 'called',
  events: DerbyEvent[],
): void {
  s.strikes += 1;
  events.push({
    kind: 'strike', strikes: s.strikes,
    reason: reason === 'called' ? 'called' : 'swing',
    timing: reason === 'called' ? undefined : reason,
  });
  if (s.strikes >= 3) {
    recordDerbyOut(s, 'strikeout', events);
  } else {
    s.phase = 'result';
    s.phaseTimer = 0.7;
    s.ball.mode = 'dead';
  }
}

function launchDerbyKick(
  s: DerbyState,
  aimDir: Vec2,
  tier: KickTiming,
  events: DerbyEvent[],
): void {
  if (tier === 'none' || tier === 'early' || tier === 'late') {
    handleDerbyStrike(s, tier === 'late' ? 'late' : 'early', events);
    return;
  }

  // Distance tuning so sweet-spot kicks can reach 22-33 m depending on precision.
  const plateDist = distFromHome(s.ball.pos);
  const sweetPrecision = clamp(1 - plateDist / DIAMOND.timingSweetRadius, 0, 1);
  const sweet = tier === 'sweet';
  const spread = (nextRand(s) - 0.5) * (sweet ? 0.1 : 0.36);
  const finalDir = aimAngleToDir(sprayAngleOf(aimDir) + spread);

  const horizSpeed = sweet
    ? 19.5 + sweetPrecision * 4.5 + nextRand(s) * 1.4
    : 13.0 + nextRand(s) * 4.2;
  const vertSpeed = sweet
    ? 11.2 + sweetPrecision * 2.4 + nextRand(s) * 0.8
    : 6.2 + nextRand(s) * 3.0;

  launchKick(s.ball, HOME, finalDir, horizSpeed, vertSpeed);
  s.phase = 'flight';

  events.push({
    kind: 'kick',
    tier,
    pos: copy(HOME),
    speed: horizSpeed,
    isGolden: s.isGoldenPitch,
  });
}

function prepareNextDerbyPitch(s: DerbyState): void {
  s.phase = 'ready';
  s.phaseTimer = 0.72;
  const upcoming = s.pitchCount + 1;
  s.isGoldenPitch = upcoming % DERBY_GOLDEN_INTERVAL === 0;
  holdBall(s.ball, 'derby-pitcher', MOUND);
  s.ball.isGolden = s.isGoldenPitch;
}

/** Advances the Kick Derby simulation by dt seconds. */
export function stepDerby(
  s: DerbyState,
  cmd: InputCommand = IDLE_INPUT,
  dt: number,
): DerbyEvent[] {
  const events: DerbyEvent[] = [];
  if (s.over || s.phase === 'over') return events;

  const kickBtn = cmd.dodge || cmd.throwHeld;
  const kickPressed = kickBtn && !s.kickBtnHeld;
  s.kickBtnHeld = kickBtn;

  s.aimDir = computeDerbyAim(cmd);

  if (s.phase === 'ready') {
    s.phaseTimer -= dt;
    if (s.phaseTimer <= 0) {
      s.pitchCount += 1;
      s.isGoldenPitch = s.pitchCount % DERBY_GOLDEN_INTERVAL === 0;
      const speed = 6.6 + nextRand(s) * 2.1;
      const curve = (nextRand(s) - 0.5) * 1.3;
      const offset = (nextRand(s) - 0.5) * 0.3;
      launchPitch(
        s.ball,
        MOUND,
        pitchTargetForOffset(offset),
        speed,
        curve,
        s.isGoldenPitch,
      );
      s.phase = 'pitch';
      events.push({
        kind: 'pitch',
        pitchNumber: s.pitchCount,
        isGolden: s.isGoldenPitch,
        speed,
      });
    }
    return events;
  }

  if (s.phase === 'pitch') {
    stepBall(s.ball, dt);
    if (kickPressed) {
      launchDerbyKick(s, s.aimDir, kickTimingTier(s.ball), events);
      return events;
    }
    if (isPitchPastPlate(s.ball)) {
      handleDerbyStrike(s, 'called', events);
    }
    return events;
  }

  if (s.phase === 'flight') {
    const res = stepBall(s.ball, dt);
    if (res.bounced) {
      const landDist = Math.round(distFromHome(s.ball.pos) * 10) / 10;
      if (!isFairPoint(s.ball.pos)) {
        // Foul balls in Derby never cost an out and preserve streak.
        if (s.strikes < 2) s.strikes += 1;
        events.push({ kind: 'foul', pos: copy(s.ball.pos), strikes: s.strikes });
        s.phase = 'result';
        s.phaseTimer = 0.85;
        s.ball.mode = 'dead';
        return events;
      }

      const zone = s.ball.clearedFence ? derbyZoneFor(Math.max(DIAMOND.fenceRadius, landDist)) : null;
      if (zone) {
        s.strikes = 0;
        s.homeRuns += 1;
        s.streak += 1;
        if (s.streak > s.bestStreak) s.bestStreak = s.streak;
        if (landDist > s.longestHr) s.longestHr = landDist;
        const mult = derbyMultiplier(s.streak);
        const goldenMult = s.isGoldenPitch ? 2 : 1;
        const points = zone.basePoints * mult * goldenMult;
        s.score += points;
        events.push({
          kind: 'homeRun',
          tier: zone.tier,
          label: zone.label,
          distance: landDist,
          basePoints: zone.basePoints,
          multiplier: mult,
          isGolden: s.isGoldenPitch,
          points,
          streak: s.streak,
        });
        s.phase = 'result';
        s.phaseTimer = 1.15;
        s.ball.mode = 'dead';
      } else {
        recordDerbyOut(s, 'short', events, landDist);
      }
    }
    return events;
  }

  if (s.phase === 'result') {
    s.phaseTimer -= dt;
    if (s.phaseTimer <= 0) {
      prepareNextDerbyPitch(s);
    }
  }

  return events;
}
