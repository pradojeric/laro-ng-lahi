import { IDLE_INPUT, type InputCommand, type Vec2 } from '../../core/types.js';
import { add, clamp, copy, directionTo, distance, length, normalize, scale, sub } from '../../core/vec2.js';
import { createStamina, stepStamina, type Stamina } from '../../core/stamina.js';
import { starsFor, type Stars, type StarThresholds } from '../../core/scoring.js';
import {
  BASES, CENTER_FIELD_DIR, DIAMOND, FIELDER_HOME_POS, FIELDER_ROLES, HOME, MOUND,
  aimAngleToDir, clampToBasepathCorridor, clampToField, isFairPoint, isInSafeZone,
  nextBase, sprayAngleOf, type BaseIndex,
} from './diamond.js';
import {
  BALL, createBall, holdBall, isLivePegThrow, isPitchPastPlate, kickTimingTier,
  launchKick, launchPitch, launchThrow, stepBall, type BallState, type KickTiming,
} from './ball.js';
import {
  chooseAiKick, chooseAiPitch, nearestFielderId, pitchTargetForOffset,
  stepFielderAi, stepRunnerAi, type AiFielderView, type AiRunnerView,
} from './ai.js';

export const TOTAL_INNINGS = 3;
export const OUTS_PER_HALF = 3;
export const MATCH_STAR_THRESHOLDS: StarThresholds = [3, 6, 10];

export const MATCH_TUNING = {
  runnerSpeed: 5.3, fielderSpeed: 5.0, sprintMult: 1.32, throwSpeed: 17.0,
  catchRadius: 0.95, throwCatchRadius: 1.55, tagRadius: 0.85, pegRadius: 0.65,
  forceBaseRadius: 1.1, moundSettleRadius: 1.45, deadDelay: 1.05, sideChangeDelay: 1.65,
  pitchMinSpeed: 5.6, pitchMaxSpeed: 10.2, pitchChargeTime: 0.85,
} as const;

export type TeamSide = 'player' | 'rival';
export type InningHalf = 'top' | 'bottom';
export type MatchPhase = 'ready' | 'pitch' | 'live' | 'dead' | 'sideChange' | 'over';
export type OutReason = 'strikeout' | 'fly' | 'force' | 'tag' | 'peg';
export type ThrowTargetKind = 'base' | 'runner' | 'teammate' | 'mound';

export interface ThrowTarget {
  pos: Vec2;
  kind: ThrowTargetKind;
  base?: BaseIndex;
  actorId?: string;
}

export interface FielderActor extends AiFielderView {
  team: TeamSide;
  vel: Vec2;
  facing: Vec2;
  stamina: Stamina;
  sprinting: boolean;
}

export interface RunnerActor extends AiRunnerView {
  team: TeamSide;
  facing: Vec2;
  stamina: Stamina;
  sprinting: boolean;
}

export interface SipaBallState {
  phase: MatchPhase;
  inning: number;
  half: InningHalf;
  outs: number;
  strikes: number;
  playerRuns: number;
  rivalRuns: number;
  ball: BallState;
  fielders: FielderActor[];
  runners: RunnerActor[];
  batterId: string;
  controlledId: string;
  aimDir: Vec2;
  throwTarget: ThrowTarget | null;
  pitchCharge: number;
  pitchOffset: number;
  pitchCharging: boolean;
  holdAllRunners: boolean;
  phaseTimer: number;
  liveTimer: number;
  throwIgnoreTimer: number;
  throwerId: string | null;
  kickBtnHeld: boolean;
  eBtnHeld: boolean;
  nextRunnerSeq: number;
  over: boolean;
  won: boolean;
  rngState: number;
}

export type SipaBallEvent =
  | { kind: 'pitch'; speed: number; curve: number }
  | { kind: 'kick'; tier: KickTiming; byTeam: TeamSide; pos: Vec2; speed: number }
  | { kind: 'strike'; strikes: number; reason: 'swing' | 'called'; timing?: 'early' | 'late' }
  | { kind: 'foul'; pos: Vec2; strikes: number }
  | { kind: 'flyCatch'; fielderId: string; pos: Vec2 }
  | { kind: 'throw'; by: string; target: Vec2 }
  | { kind: 'pegOut'; runnerId: string; pos: Vec2 }
  | { kind: 'out'; reason: OutReason; runnerId: string; outs: number; base?: BaseIndex }
  | { kind: 'safe'; runnerId: string; base: BaseIndex }
  | { kind: 'run'; team: TeamSide; playerRuns: number; rivalRuns: number }
  | { kind: 'homeRun'; byTeam: TeamSide; distance: number; runsScored: number }
  | { kind: 'sideChange'; inning: number; half: InningHalf }
  | { kind: 'gameOver'; won: boolean; playerRuns: number; rivalRuns: number };

function nextRand(s: SipaBallState): number {
  s.rngState = (Math.imul(1664525, s.rngState) + 1013904223) >>> 0;
  return s.rngState / 4294967296;
}

export const battingTeam = (s: Readonly<SipaBallState>): TeamSide =>
  s.half === 'top' ? 'player' : 'rival';
export const fieldingTeam = (s: Readonly<SipaBallState>): TeamSide =>
  s.half === 'top' ? 'rival' : 'player';
export const matchScore = (s: Readonly<SipaBallState>): number =>
  s.playerRuns + (s.won ? 3 : 0);
export const matchStars = (s: Readonly<SipaBallState>): Stars =>
  starsFor(matchScore(s), MATCH_STAR_THRESHOLDS);

/** Returns [1B, 2B, 3B] occupancy flags for HUD base-diamond display. */
export function occupiedBases(s: Readonly<SipaBallState>): [boolean, boolean, boolean] {
  let b1 = false, b2 = false, b3 = false;
  for (const r of s.runners) {
    if (!r.active || !r.onBase) continue;
    if (r.currentBase === 1) b1 = true;
    else if (r.currentBase === 2) b2 = true;
    else if (r.currentBase === 3) b3 = true;
  }
  return [b1, b2, b3];
}

function buildFielders(team: TeamSide): FielderActor[] {
  return FIELDER_ROLES.map((role) => ({
    id: `${team}-${role}`, role, team, pos: copy(FIELDER_HOME_POS[role]),
    vel: { x: 0, z: 0 }, facing: directionTo(FIELDER_HOME_POS[role], HOME),
    hasBall: role === 'pitcher', throwCooldown: 0, stamina: createStamina(), sprinting: false,
  }));
}

function createBatter(s: SipaBallState): RunnerActor {
  const team = battingTeam(s);
  return {
    id: `${team}-runner-${s.nextRunnerSeq++}`, team, pos: { x: 0.45, z: 0.45 },
    vel: { x: 0, z: 0 }, facing: copy(CENTER_FIELD_DIR), currentBase: 0, targetBase: 1,
    onBase: true, forced: true, isBatter: true, active: true,
    stamina: createStamina(), sprinting: false,
  };
}

/** Recomputes which runners are forced to vacate their currentBase. */
export function updateForceStates(s: SipaBallState): void {
  const active = s.runners.filter((r) => r.active);
  const hasBatter = active.some((r) => r.isBatter && r.currentBase === 0);
  const on1 = active.some((r) => !r.isBatter && r.currentBase === 1);
  const on2 = active.some((r) => !r.isBatter && r.currentBase === 2);
  for (const r of active) {
    const pushedOffOccupied =
      r.currentBase !== 0 &&
      !r.onBase &&
      active.some((o) => o.id !== r.id && o.currentBase === r.currentBase && o.onBase);
    if (pushedOffOccupied) r.forced = true;
    else if (r.isBatter && r.currentBase === 0) r.forced = true;
    else if (r.currentBase === 1) r.forced = hasBatter;
    else if (r.currentBase === 2) r.forced = hasBatter && on1;
    else if (r.currentBase === 3) r.forced = hasBatter && on1 && on2;
    else r.forced = false;
  }
}

function prepareNextPitch(s: SipaBallState): void {
  s.phase = 'ready';
  s.holdAllRunners = false;
  s.pitchCharge = 0;
  s.pitchCharging = false;
  s.liveTimer = 0;
  s.throwIgnoreTimer = 0;
  s.throwerId = null;
  s.throwTarget = null;
  s.fielders = buildFielders(fieldingTeam(s));
  holdBall(s.ball, s.fielders[0].id, s.fielders[0].pos);

  s.runners = s.runners.filter((r) => r.active && !r.isBatter);
  for (const r of s.runners) {
    r.pos = copy(BASES[r.currentBase]);
    r.vel = { x: 0, z: 0 };
    r.onBase = true;
    r.targetBase = nextBase(r.currentBase);
    r.forced = false;
  }
  const batter = createBatter(s);
  s.batterId = batter.id;
  s.runners.unshift(batter);
  updateForceStates(s);
  s.controlledId = s.half === 'top' ? batter.id : s.fielders[0].id;
  s.phaseTimer = s.half === 'top' ? 0.75 + nextRand(s) * 0.45 : 0;
}

export function createSipaBallState(seed = 2026): SipaBallState {
  const state: SipaBallState = {
    phase: 'ready', inning: 1, half: 'top', outs: 0, strikes: 0,
    playerRuns: 0, rivalRuns: 0, ball: createBall(MOUND), fielders: [], runners: [],
    batterId: '', controlledId: '', aimDir: copy(CENTER_FIELD_DIR), throwTarget: null,
    pitchCharge: 0, pitchOffset: 0, pitchCharging: false, holdAllRunners: false,
    phaseTimer: 0.85, liveTimer: 0, throwIgnoreTimer: 0, throwerId: null,
    kickBtnHeld: false, eBtnHeld: false, nextRunnerSeq: 1,
    over: false, won: false, rngState: seed >>> 0 || 1,
  };
  prepareNextPitch(state);
  return state;
}

function finishMatch(s: SipaBallState, events: SipaBallEvent[]): void {
  if (s.over) return;
  s.phase = 'over';
  s.over = true;
  s.won = s.playerRuns > s.rivalRuns;
  s.ball.mode = 'dead';
  events.push({ kind: 'gameOver', won: s.won, playerRuns: s.playerRuns, rivalRuns: s.rivalRuns });
}

function recordOut(
  s: SipaBallState, runner: RunnerActor | null, reason: OutReason,
  events: SipaBallEvent[], base?: BaseIndex,
): void {
  if (runner) {
    runner.active = false;
    runner.vel = { x: 0, z: 0 };
  }
  s.outs += 1;
  events.push({ kind: 'out', reason, runnerId: runner ? runner.id : s.batterId, outs: s.outs, base });
  updateForceStates(s);

  if (s.outs >= OUTS_PER_HALF) {
    if (s.inning >= TOTAL_INNINGS) {
      if ((s.half === 'top' && s.rivalRuns > s.playerRuns) ||
          (s.half === 'bottom' && s.playerRuns !== s.rivalRuns)) {
        finishMatch(s, events);
        return;
      }
    }
    s.phase = 'sideChange';
    s.phaseTimer = MATCH_TUNING.sideChangeDelay;
    s.ball.mode = 'dead';
  }
}

function scoreRun(
  s: SipaBallState,
  runner: RunnerActor,
  events: SipaBallEvent[],
  deferWalkOff = false,
): void {
  runner.active = false;
  runner.vel = { x: 0, z: 0 };
  const team = battingTeam(s);
  if (team === 'player') s.playerRuns += 1;
  else s.rivalRuns += 1;
  events.push({ kind: 'run', team, playerRuns: s.playerRuns, rivalRuns: s.rivalRuns });
  if (!deferWalkOff && s.inning >= TOTAL_INNINGS && s.half === 'bottom' && s.rivalRuns > s.playerRuns) {
    finishMatch(s, events);
  }
}

function computeKickAim(cmd: InputCommand): Vec2 {
  const raw = cmd.aim ? directionTo(HOME, cmd.aim) : length(cmd.move) > 0.15 ? cmd.move : null;
  if (!raw) return copy(CENTER_FIELD_DIR);
  return aimAngleToDir(clamp(sprayAngleOf(raw), -Math.PI * 0.34, Math.PI * 0.34));
}

function handleStrike(s: SipaBallState, reason: 'early' | 'late' | 'called', events: SipaBallEvent[]): void {
  s.strikes += 1;
  events.push({
    kind: 'strike', strikes: s.strikes,
    reason: reason === 'called' ? 'called' : 'swing',
    timing: reason === 'called' || s.half === 'bottom' ? undefined : reason,
  });
  if (s.strikes >= 3) {
    s.strikes = 0;
    const batter = s.runners.find((r) => r.id === s.batterId) ?? null;
    recordOut(s, batter, 'strikeout', events);
    if (s.phase !== 'sideChange' && s.phase !== 'over') {
      s.phase = 'dead';
      s.phaseTimer = MATCH_TUNING.deadDelay;
      s.ball.mode = 'dead';
    }
  } else {
    s.phase = 'dead';
    s.phaseTimer = MATCH_TUNING.deadDelay * 0.75;
    s.ball.mode = 'dead';
  }
}

function executeKick(s: SipaBallState, aimDir: Vec2, tier: KickTiming, events: SipaBallEvent[]): void {
  if (tier !== 'sweet' && tier !== 'good') {
    handleStrike(s, tier === 'late' ? 'late' : 'early', events);
    return;
  }
  const sweet = tier === 'sweet';
  const spread = (nextRand(s) - 0.5) * (sweet ? 0.14 : 0.42);
  const finalDir = aimAngleToDir(sprayAngleOf(aimDir) + spread);
  const horizSpeed = sweet ? 17.2 + nextRand(s) * 4.4 : 11.2 + nextRand(s) * 5.2;
  const vertSpeed = sweet ? 8.6 + nextRand(s) * 3.8 : 2.8 + nextRand(s) * 5.8;

  launchKick(s.ball, HOME, finalDir, horizSpeed, vertSpeed);
  s.phase = 'live';
  s.liveTimer = 0;
  const batter = s.runners.find((r) => r.id === s.batterId);
  if (batter) {
    batter.pos = copy(HOME);
    batter.onBase = false;
    batter.currentBase = 0;
    batter.targetBase = 1;
    batter.forced = true;
  }
  updateForceStates(s);
  events.push({ kind: 'kick', tier, byTeam: battingTeam(s), pos: copy(HOME), speed: horizSpeed });
}

function moveFielder(f: FielderActor, moveDir: Vec2, wantsSprint: boolean, dt: number): void {
  const moving = length(moveDir) > 0.1;
  f.sprinting = stepStamina(f.stamina, wantsSprint, moving, dt);
  const speed = MATCH_TUNING.fielderSpeed * (f.sprinting ? MATCH_TUNING.sprintMult : 1);
  const dir = moving ? normalize(moveDir) : { x: 0, z: 0 };
  f.vel = scale(dir, speed);
  if (moving) f.facing = copy(dir);
  f.pos = clampToField(add(f.pos, scale(f.vel, dt)));
  f.throwCooldown = Math.max(0, f.throwCooldown - dt);
}

function moveRunner(
  s: SipaBallState, r: RunnerActor, moveDir: Vec2, wantsSprint: boolean,
  dt: number, events: SipaBallEvent[],
): void {
  if (!r.active) return;
  const moving = length(moveDir) > 0.1;
  r.sprinting = stepStamina(r.stamina, wantsSprint, moving, dt);
  const speed = MATCH_TUNING.runnerSpeed * (r.sprinting ? MATCH_TUNING.sprintMult : 1);
  const dir = moving ? normalize(moveDir) : { x: 0, z: 0 };
  r.vel = scale(dir, speed);
  if (moving) r.facing = copy(dir);
  r.pos = clampToBasepathCorridor(add(r.pos, scale(r.vel, dt)));

  if (isInSafeZone(r.pos, r.targetBase)) {
    if (r.targetBase === 0 && r.currentBase === 3) {
      scoreRun(s, r, events);
      return;
    }
    const reached = r.targetBase;
    for (const other of s.runners) {
      if (other.active && other.id !== r.id && other.currentBase === reached) {
        other.onBase = false;
        other.forced = true;
        other.targetBase = nextBase(reached);
      }
    }
    r.currentBase = reached;
    r.targetBase = nextBase(reached);
    r.isBatter = false;
    r.forced = false;
    r.onBase = true;
    events.push({ kind: 'safe', runnerId: r.id, base: reached });
    updateForceStates(s);
    if (!moving) r.pos = copy(BASES[reached]);
    return;
  }

  const occupiedByOther =
    r.currentBase !== 0 &&
    s.runners.some((o) => o.active && o.id !== r.id && o.currentBase === r.currentBase && o.onBase);
  if (!moving && r.currentBase !== 0 && !occupiedByOther && isInSafeZone(r.pos, r.currentBase)) {
    r.pos = copy(BASES[r.currentBase]);
    r.onBase = true;
  } else {
    r.onBase = r.currentBase !== 0 && !occupiedByOther && isInSafeZone(r.pos, r.currentBase);
  }
}

function throwFromFielder(s: SipaBallState, f: FielderActor, target: Vec2, events: SipaBallEvent[]): void {
  f.hasBall = false;
  f.throwCooldown = 0.35;
  s.throwerId = f.id;
  s.throwIgnoreTimer = 0.22;
  launchThrow(s.ball, f.pos, target, MATCH_TUNING.throwSpeed);
  f.facing = directionTo(f.pos, target);
  events.push({ kind: 'throw', by: f.id, target: copy(target) });
}

function resolvePlayerThrowTarget(
  s: SipaBallState,
  holder: FielderActor,
  cmd: InputCommand,
): ThrowTarget {
  const candidates: { target: ThrowTarget; forcedBase?: boolean }[] = [];
  const forcedBases = new Set<BaseIndex>();
  for (const r of s.runners) {
    if (!r.active || r.onBase) continue;
    if (r.forced) forcedBases.add(r.targetBase);
    const d = distance(holder.pos, r.pos);
    const leadT = Math.min(0.45, (d / MATCH_TUNING.throwSpeed) * 0.55);
    const leadPos = clampToField(add(r.pos, scale(r.vel, leadT)));
    candidates.push({ target: { pos: leadPos, kind: 'runner', actorId: r.id } });
  }
  for (let i = 0; i < 4; i++) {
    const base = i as BaseIndex;
    candidates.push({
      target: { pos: copy(BASES[base]), kind: 'base', base },
      forcedBase: forcedBases.has(base),
    });
  }
  for (const f of s.fielders) {
    if (f.id === holder.id) continue;
    candidates.push({ target: { pos: copy(f.pos), kind: 'teammate', actorId: f.id } });
  }
  if (distance(holder.pos, MOUND) > 1.2) {
    candidates.push({ target: { pos: copy(MOUND), kind: 'mound' } });
  }

  if (cmd.aim) {
    let best = candidates[0].target;
    let bestScore = Infinity;
    for (const c of candidates) {
      const rawDist = distance(cmd.aim, c.target.pos);
      let score = rawDist;
      if (c.target.kind === 'runner' && rawDist <= 4.0) score -= 1.25;
      else if (c.forcedBase) score -= 0.85;
      if (distance(holder.pos, c.target.pos) < 0.85) score += 6.0;
      if (score < bestScore) {
        bestScore = score;
        best = c.target;
      }
    }
    return best;
  }

  if (length(cmd.move) > 0.15) {
    const moveDir = normalize(cmd.move);
    let best = candidates[0].target;
    let bestDot = -Infinity;
    for (const c of candidates) {
      if (distance(holder.pos, c.target.pos) < 0.85) continue;
      const dir = directionTo(holder.pos, c.target.pos);
      let score = moveDir.x * dir.x + moveDir.z * dir.z;
      if (c.forcedBase) score += 0.15;
      else if (c.target.kind === 'runner') score += 0.1;
      if (score > bestDot) {
        bestDot = score;
        best = c.target;
      }
    }
    return best;
  }

  // Fallback with no aim or movement: forced base -> nearest off-base runner -> mound -> 1B.
  const forcedCand = candidates.find((c) => c.forcedBase && distance(holder.pos, c.target.pos) >= 0.85);
  if (forcedCand) return forcedCand.target;
  const runnerCand = candidates.find((c) => c.target.kind === 'runner');
  if (runnerCand) return runnerCand.target;
  const moundCand = candidates.find((c) => c.target.kind === 'mound');
  if (moundCand) return moundCand.target;
  return { pos: copy(BASES[1]), kind: 'base', base: 1 };
}

function stepReady(
  s: SipaBallState, cmd: InputCommand, kickPressed: boolean, kickHeld: boolean,
  dt: number, events: SipaBallEvent[],
): void {
  if (s.half === 'top') {
    s.aimDir = computeKickAim(cmd);
    s.phaseTimer -= dt;
    if (s.phaseTimer <= 0) {
      const plan = chooseAiPitch(() => nextRand(s), s.strikes, s.inning);
      s.fielders[0].hasBall = false;
      launchPitch(s.ball, s.fielders[0].pos, pitchTargetForOffset(plan.targetOffset), plan.speed, plan.curveAccel);
      s.phase = 'pitch';
      events.push({ kind: 'pitch', speed: plan.speed, curve: plan.curveAccel });
    }
    return;
  }

  const pitchRight: Vec2 = { x: Math.SQRT1_2, z: -Math.SQRT1_2 };
  if (cmd.aim) {
    const rel = sub(cmd.aim, HOME);
    s.pitchOffset = clamp(rel.x * pitchRight.x + rel.z * pitchRight.z, -0.65, 0.65);
  } else if (length(cmd.move) > 0.1) {
    const lat = cmd.move.x * pitchRight.x + cmd.move.z * pitchRight.z;
    s.pitchOffset = clamp(s.pitchOffset + lat * dt * 1.6, -0.65, 0.65);
  }
  const target = pitchTargetForOffset(s.pitchOffset);
  s.aimDir = directionTo(MOUND, target);

  if (kickPressed && !s.pitchCharging) {
    s.pitchCharging = true;
    s.pitchCharge = 0.08;
  } else if (s.pitchCharging && kickHeld) {
    s.pitchCharge = Math.min(1, s.pitchCharge + dt / MATCH_TUNING.pitchChargeTime);
  } else if (s.pitchCharging && !kickHeld) {
    const speed = MATCH_TUNING.pitchMinSpeed +
      (MATCH_TUNING.pitchMaxSpeed - MATCH_TUNING.pitchMinSpeed) * s.pitchCharge;
    const curve = -s.pitchOffset * 2.2;
    s.fielders[0].hasBall = false;
    launchPitch(s.ball, s.fielders[0].pos, target, speed, curve);
    s.pitchCharging = false;
    s.pitchCharge = 0;
    s.phase = 'pitch';
    events.push({ kind: 'pitch', speed, curve });
  }
}

function stepPitch(
  s: SipaBallState, cmd: InputCommand, kickPressed: boolean, dt: number, events: SipaBallEvent[],
): void {
  stepBall(s.ball, dt);
  if (s.half === 'top') {
    s.aimDir = computeKickAim(cmd);
    if (kickPressed) {
      executeKick(s, s.aimDir, kickTimingTier(s.ball), events);
      return;
    }
  } else {
    const aiKick = chooseAiKick(s.ball, () => nextRand(s), s.strikes);
    if (aiKick.swing) {
      executeKick(s, aiKick.aimDir, kickTimingTier(s.ball), events);
      return;
    }
  }
  if (isPitchPastPlate(s.ball)) handleStrike(s, 'called', events);
}

function checkHolderOuts(s: SipaBallState, events: SipaBallEvent[]): boolean {
  const holder = s.fielders.find((f) => f.hasBall);
  if (!holder) return false;
  for (const r of s.runners) {
    if (!r.active || r.onBase) continue;
    if (distance(holder.pos, r.pos) <= MATCH_TUNING.tagRadius) {
      recordOut(s, r, 'tag', events);
      if (s.phase !== 'live') return true;
      continue;
    }
    if (r.forced && distance(holder.pos, BASES[r.targetBase]) <= MATCH_TUNING.forceBaseRadius) {
      recordOut(s, r, 'force', events, r.targetBase);
      if (s.phase !== 'live') return true;
    }
  }
  return false;
}

function stepLive(
  s: SipaBallState, cmd: InputCommand, kickPressed: boolean, ePressed: boolean,
  dt: number, events: SipaBallEvent[],
): void {
  s.liveTimer += dt;
  s.throwIgnoreTimer = Math.max(0, s.throwIgnoreTimer - dt);
  s.throwTarget = null;
  for (const f of s.fielders) {
    f.hasBall = s.ball.mode === 'held' && s.ball.holderId === f.id;
  }
  if (checkHolderOuts(s, events)) return;

  const ballRes = stepBall(s.ball, dt);

  if (ballRes.crossedFenceAir) {
    s.strikes = 0;
    const activeRunners = s.runners.filter((r) => r.active);
    const count = activeRunners.length;
    const team = battingTeam(s);
    for (const r of activeRunners) scoreRun(s, r, events, true);
    events.push({
      kind: 'homeRun', byTeam: team,
      distance: Math.max(DIAMOND.fenceRadius, Math.round(s.ball.maxDistance * 10) / 10),
      runsScored: count,
    });
    if (s.inning >= TOTAL_INNINGS && s.half === 'bottom' && s.rivalRuns > s.playerRuns) {
      finishMatch(s, events);
      return;
    }
    if (!s.over) {
      s.phase = 'dead';
      s.phaseTimer = MATCH_TUNING.deadDelay + 0.5;
      s.ball.mode = 'dead';
    }
    return;
  }

  if (s.ball.mode === 'kicked' && s.ball.bounces >= 1) {
    if (!s.ball.passedInfieldFair && !isFairPoint(s.ball.pos)) {
      if (s.strikes < 2) s.strikes += 1;
      events.push({ kind: 'foul', pos: copy(s.ball.pos), strikes: s.strikes });
      const batter = s.runners.find((r) => r.id === s.batterId);
      if (batter) {
        batter.pos = { x: 0.45, z: 0.45 };
        batter.currentBase = 0;
        batter.onBase = true;
      }
      s.phase = 'dead';
      s.phaseTimer = MATCH_TUNING.deadDelay;
      s.ball.mode = 'dead';
      return;
    }
    // Confirmed fair ball after bounce: reset strike count for the next batter.
    s.strikes = 0;
  }

  if (s.half === 'top') {
    if (ePressed) s.holdAllRunners = true;
    const activeRunners = s.runners.filter((r) => r.active);
    if (!activeRunners.some((r) => r.id === s.controlledId) && activeRunners.length > 0) {
      s.controlledId = activeRunners[0].id;
    }
  } else {
    const holder = s.fielders.find((f) => f.hasBall);
    if (holder) s.controlledId = holder.id;
    else if (ePressed) {
      const idx = s.fielders.findIndex((f) => f.id === s.controlledId);
      s.controlledId = s.fielders[(idx + 1) % s.fielders.length].id;
    } else {
      const nearest = nearestFielderId(s.fielders, s.ball);
      if (nearest) s.controlledId = nearest;
    }
  }

  for (const r of s.runners) {
    if (!r.active) continue;
    if (s.half === 'top' && r.id === s.controlledId) {
      const isFly = s.ball.mode === 'kicked' && s.ball.bounces === 0;
      if (isFly && !r.isBatter) moveRunner(s, r, { x: 0, z: 0 }, false, dt, events);
      else {
        if (length(cmd.move) > 0.15) s.holdAllRunners = false;
        moveRunner(s, r, cmd.move, cmd.sprint, dt, events);
      }
    } else {
      const aiAct = stepRunnerAi(r, s.runners, s.ball, s.fielders, s.holdAllRunners);
      moveRunner(s, r, aiAct.move, aiAct.sprint, dt, events);
    }
    if (s.over) return;
  }

  for (const f of s.fielders) {
    if (s.half === 'bottom' && f.id === s.controlledId) {
      moveFielder(f, cmd.move, cmd.sprint, dt);
      if (f.hasBall) {
        const lock = resolvePlayerThrowTarget(s, f, cmd);
        s.throwTarget = lock;
        s.aimDir = directionTo(f.pos, lock.pos);
        if (kickPressed && f.throwCooldown <= 0) {
          throwFromFielder(s, f, lock.pos, events);
          s.throwTarget = null;
        }
      }
    } else {
      const aiAct = stepFielderAi(f, s.fielders, s.ball, s.runners);
      moveFielder(f, aiAct.move, aiAct.sprint, dt);
      if (f.hasBall && aiAct.throwTarget && f.throwCooldown <= 0) {
        throwFromFielder(s, f, aiAct.throwTarget, events);
      }
    }
    if (f.hasBall) {
      s.ball.pos = copy(f.pos);
      s.ball.y = 1.05;
    }
  }

  if (isLivePegThrow(s.ball)) {
    for (const r of s.runners) {
      if (!r.active || r.onBase) continue;
      if (distance(s.ball.pos, r.pos) <= MATCH_TUNING.pegRadius) {
        s.ball.bounces = 1;
        s.ball.vel = scale(s.ball.vel, -0.25);
        s.ball.vy = 2.0;
        events.push({ kind: 'pegOut', runnerId: r.id, pos: copy(r.pos) });
        recordOut(s, r, 'peg', events);
        if (s.phase !== 'live') return;
        break;
      }
    }
  }

  if ((s.ball.mode === 'kicked' || s.ball.mode === 'thrown') && s.ball.y <= BALL.catchMaxHeight) {
    const catchR = s.ball.mode === 'thrown' ? MATCH_TUNING.throwCatchRadius : MATCH_TUNING.catchRadius;
    for (const f of s.fielders) {
      if (s.throwIgnoreTimer > 0 && f.id === s.throwerId) continue;
      if (distance(f.pos, s.ball.pos) <= catchR) {
        const isFlyCatch = s.ball.mode === 'kicked' && s.ball.bounces === 0;
        f.hasBall = true;
        f.throwCooldown = 0.25;
        holdBall(s.ball, f.id, f.pos);
        if (isFlyCatch) {
          s.strikes = 0;
          events.push({ kind: 'flyCatch', fielderId: f.id, pos: copy(f.pos) });
          const batter = s.runners.find((r) => r.id === s.batterId && r.active) ?? null;
          recordOut(s, batter, 'fly', events);
          if (s.phase !== 'live') return;
        }
        break;
      }
    }
  }

  if (checkHolderOuts(s, events)) return;

  const allSettled = s.runners.every((r) => !r.active || r.onBase);
  const pitcher = s.fielders[0];
  if (
    allSettled &&
    ((pitcher.hasBall && distance(pitcher.pos, MOUND) <= MATCH_TUNING.moundSettleRadius) ||
      s.liveTimer > 12)
  ) {
    s.phase = 'dead';
    s.phaseTimer = MATCH_TUNING.deadDelay;
    s.ball.mode = 'dead';
  }
}

/** Advances the 5v5 Sipa Ball simulation by dt seconds. */
export function stepSipaBall(
  s: SipaBallState, cmd: InputCommand = IDLE_INPUT, dt: number,
): SipaBallEvent[] {
  const events: SipaBallEvent[] = [];
  if (s.over || s.phase === 'over') return events;

  const kickBtn = cmd.dodge || cmd.throwHeld;
  const kickPressed = kickBtn && !s.kickBtnHeld;
  s.kickBtnHeld = kickBtn;

  const eBtn = cmd.action && !cmd.dodge;
  const ePressed = eBtn && !s.eBtnHeld;
  s.eBtnHeld = eBtn;

  if (s.phase !== 'live') s.throwTarget = null;
  if (s.phase === 'ready') stepReady(s, cmd, kickPressed, kickBtn, dt, events);
  else if (s.phase === 'pitch') stepPitch(s, cmd, kickPressed, dt, events);
  else if (s.phase === 'live') stepLive(s, cmd, kickPressed, ePressed, dt, events);
  else if (s.phase === 'dead') {
    s.phaseTimer -= dt;
    if (s.phaseTimer <= 0) prepareNextPitch(s);
  } else if (s.phase === 'sideChange') {
    s.phaseTimer -= dt;
    if (s.phaseTimer <= 0) {
      s.outs = 0;
      s.strikes = 0;
      s.runners = [];
      if (s.half === 'top') s.half = 'bottom';
      else {
        s.half = 'top';
        s.inning += 1;
      }
      events.push({ kind: 'sideChange', inning: s.inning, half: s.half });
      prepareNextPitch(s);
    }
  }
  return events;
}
