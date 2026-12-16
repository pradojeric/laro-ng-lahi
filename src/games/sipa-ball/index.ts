import type { Role, Vec2 } from '../../core/types';
import type { GameScene, SceneContext } from '../../core/scene-manager';
import { Footsteps } from '../../core/audio';
import { clamp } from '../../core/vec2';
import { OcclusionCutout } from '../../entities/occlusion-cutout';
import { starLine } from '../../ui/stars';
import { HOME, MOUND } from './diamond';
import {
  OUTS_PER_HALF,
  TOTAL_INNINGS,
  battingTeam,
  createSipaBallState,
  matchScore,
  matchStars,
  occupiedBases,
  stepSipaBall,
  type SipaBallState,
} from './sim';
import {
  DERBY_MAX_OUTS,
  createDerbyState,
  derbyMultiplier,
  derbyStars,
  stepDerby,
  type DerbyState,
} from './derby';
import { SipaBallView } from './view';
import {
  playDerbyFeedback,
  playMatchFeedback,
} from './feedback';

const PLATE_FOCUS: Vec2 = { x: (HOME.x + MOUND.x) * 0.64, z: (HOME.z + MOUND.z) * 0.64 };
const DIAMOND_CENTER: Vec2 = { x: -5, z: -5 };
const PLATE_VIEW_SIZE = 13.5;

function dots(filled: number, total: number): string {
  const n = Math.max(0, Math.min(total, filled));
  return '●'.repeat(n) + '○'.repeat(total - n);
}

function controlledActor(state: SipaBallState): { pos: Vec2; stamina: { value: number; exhausted: boolean } } | null {
  const runner = state.runners.find((r) => r.id === state.controlledId && r.active);
  if (runner) return runner;
  const fielder = state.fielders.find((f) => f.id === state.controlledId);
  if (fielder) return fielder;
  return null;
}

function controlledPos(state: SipaBallState): Vec2 {
  return controlledActor(state)?.pos ?? HOME;
}

function matchHelpFor(state: SipaBallState): string {
  const playerBatting = battingTeam(state) === 'player';
  if (playerBatting) {
    if (state.phase === 'live') {
      return 'WASD: run bases & dodge pegs · Shift: sprint · E: hold all runners · Esc: pause';
    }
    return 'Mouse / WASD: aim kick · Space / Click: kick on green for Swak! · Esc: pause';
  }
  if (state.phase === 'live') {
    return 'WASD: field/catch · Shift: sprint · Mouse + Space/Click: throw to base or peg runner · E: switch fielder · Esc: pause';
  }
  return 'Mouse / A-D: aim pitch lane · Hold & release Space / Click: roll pitch (slow/fast) · Esc: pause';
}

function matchStatusLines(state: SipaBallState): string[] {
  const stars = starLine(matchStars(state));
  const playerBatting = battingTeam(state) === 'player';
  const inningTag = state.inning > TOTAL_INNINGS
    ? `Extra Inning ${state.inning}`
    : `Inning ${state.inning}/${TOTAL_INNINGS}`;
  const halfLabel = state.half === 'top' ? 'Top (Kicking)' : 'Bottom (Fielding)';
  const [b1, b2, b3] = occupiedBases(state);
  const bases = `Bases: [1B${b1 ? '●' : '○'} 2B${b2 ? '●' : '○'} 3B${b3 ? '●' : '○'}]`;

  let goal: string;
  if (state.phase === 'sideChange') {
    goal = 'Palit-Taya! Switching sides...';
  } else if (state.phase === 'dead') {
    goal = playerBatting ? 'Play settled — next kicker up...' : 'Play settled — back to the mound...';
  } else if (playerBatting) {
    goal = state.phase === 'live'
      ? 'Run bases! Release WASD on a base or press E to hold.'
      : 'Time your kick on the green ring!';
  } else if (state.phase === 'live') {
    const holder = state.fielders.find((f) => f.id === state.controlledId && f.hasBall);
    goal = holder
      ? 'Aim & throw to a base (force-out) or at a runner (Tama)!'
      : 'Field the ball! Press E to switch fielder.';
  } else if (state.phase === 'pitch') {
    goal = 'Pitch rolling toward home plate...';
  } else {
    goal = state.pitchCharging ? 'Release to roll pitch!' : 'Aim lane & hold Space/Click to pitch!';
  }

  return [
    `You ${state.playerRuns} - ${state.rivalRuns} Rival  ${stars}`,
    `${inningTag} · ${halfLabel}`,
    `Outs: ${dots(state.outs, OUTS_PER_HALF)} · Strikes: ${dots(state.strikes, 3)}`,
    bases,
    goal,
  ];
}

function matchResultFor(state: SipaBallState): { headline: string; lines: string[] } {
  const score = matchScore(state);
  return {
    headline: state.won ? 'Panalo! (You won the match!)' : 'Talo! (Rivals took the diamond)',
    lines: [
      `Final score: You ${state.playerRuns} - ${state.rivalRuns} Rival`,
      `Innings played: ${state.inning}`,
      `Match points: ${score}${state.won ? ' (includes +3 win bonus)' : ''}`,
    ],
  };
}

function createFiveVFiveMatch(ctx: SceneContext): GameScene {
  const state = createSipaBallState();
  const view = new SipaBallView();
  const steps = new Footsteps(ctx.audio);
  const cutout = new OcclusionCutout(() => controlledPos(state)).add(...view.props);
  let finished = false;
  let lastHelp = '';

  const syncHelp = (): void => {
    const next = matchHelpFor(state);
    if (next !== lastHelp) {
      lastHelp = next;
      ctx.hud.setHelp(next);
    }
  };
  syncHelp();

  return {
    id: 'sipa-ball',
    scene: view.scene,
    cutout,
    viewSize: PLATE_VIEW_SIZE,
    tune: 'game',
    fixedUpdate(dt, input) {
      for (const e of stepSipaBall(state, input, dt)) {
        playMatchFeedback(ctx, view, state, e);
      }

      if (state.phase === 'live') {
        steps.update(controlledPos(state));
      }

      if (state.over && !finished) {
        finished = true;
        ctx.finishGame({
          gameId: 'sipa-ball',
          role: 'standard',
          won: state.won,
          score: matchScore(state),
          stars: matchStars(state),
          ...matchResultFor(state),
        });
      }
    },
    frameUpdate(frameDt) {
      view.syncMatch(state, frameDt);
      syncHelp();
      const actor = state.phase === 'live' ? controlledActor(state) : null;
      if (actor) ctx.hud.setStamina(actor.stamina.value, actor.stamina.exhausted);
      else ctx.hud.setStamina(null);
      const urgent = state.outs === OUTS_PER_HALF - 1 && state.phase === 'live';
      ctx.hud.setStatus('Sipa Ball', matchStatusLines(state), urgent);
    },
    cameraFocus: () => {
      if (state.phase === 'ready' || state.phase === 'pitch') return PLATE_FOCUS;
      const actorPos = controlledPos(state);
      return {
        x: clamp(state.ball.pos.x * 0.55 + actorPos.x * 0.45, -18, 2),
        z: clamp(state.ball.pos.z * 0.55 + actorPos.z * 0.45, -18, 2),
      };
    },
    cameraViewSize: () => {
      if (state.phase === 'ready' || state.phase === 'pitch') return PLATE_VIEW_SIZE;
      const actorPos = controlledPos(state);
      const spread = Math.max(
        Math.hypot(state.ball.pos.x - DIAMOND_CENTER.x, state.ball.pos.z - DIAMOND_CENTER.z),
        Math.hypot(state.ball.pos.x - actorPos.x, state.ball.pos.z - actorPos.z),
      );
      return clamp(13.5 + spread * 0.45, PLATE_VIEW_SIZE, 22);
    },
    dispose: () => view.dispose(),
  };
}

function derbyStatusLines(state: DerbyState): string[] {
  const stars = starLine(derbyStars(state));
  const mult = derbyMultiplier(state.streak);
  const prompt = state.isGoldenPitch
    ? 'Bolang Ginto! 2x points — blast it past 22m!'
    : state.phase === 'flight'
      ? 'Watch it fly...'
      : 'Kick on green to launch past the 22m fence!';
  return [
    `Score: ${state.score}  ${stars}`,
    `Home Runs: ${state.homeRuns} · Streak: ${state.streak} (x${mult})`,
    `Outs Left: ${state.outsLeft} / ${DERBY_MAX_OUTS} · Strikes: ${dots(state.strikes, 3)}`,
    prompt,
  ];
}

function derbyResultFor(state: DerbyState): { headline: string; lines: string[] } {
  const stars = derbyStars(state);
  return {
    headline: stars > 0 ? 'Astig! (Great Kick Derby!)' : 'Subok ulit! (Keep swinging!)',
    lines: [
      `Final score: ${state.score}`,
      `Home Runs: ${state.homeRuns}`,
      `Best streak: ${state.bestStreak}`,
      `Longest blast: ${state.longestHr > 0 ? `${Math.round(state.longestHr)}m` : '—'}`,
    ],
  };
}

function createKickDerby(ctx: SceneContext): GameScene {
  const state = createDerbyState();
  const view = new SipaBallView();
  const cutout = new OcclusionCutout(() => state.batterPos).add(...view.props);
  let finished = false;

  ctx.hud.setHelp('Mouse / WASD: aim · Space / Click: kick on green to blast past the 22m fence! · Esc: pause');

  return {
    id: 'sipa-ball',
    scene: view.scene,
    cutout,
    viewSize: PLATE_VIEW_SIZE,
    tune: 'game',
    fixedUpdate(dt, input) {
      for (const e of stepDerby(state, input, dt)) {
        playDerbyFeedback(ctx, view, state, e);
      }

      if (state.over && !finished) {
        finished = true;
        ctx.finishGame({
          gameId: 'sipa-ball',
          role: 'it',
          won: state.won,
          score: state.score,
          stars: derbyStars(state),
          ...derbyResultFor(state),
        });
      }
    },
    frameUpdate(frameDt) {
      view.syncDerby(state, frameDt);
      ctx.hud.setStamina(null);
      ctx.hud.setStatus('Kick Derby', derbyStatusLines(state), state.outsLeft <= 2);
    },
    cameraFocus: () => {
      if (state.phase === 'ready' || state.phase === 'pitch') return PLATE_FOCUS;
      return {
        x: clamp(state.ball.pos.x * 0.65 - 2, -22, 1),
        z: clamp(state.ball.pos.z * 0.65 - 2, -22, 1),
      };
    },
    cameraViewSize: () => {
      if (state.phase === 'ready' || state.phase === 'pitch') return PLATE_VIEW_SIZE;
      const dist = Math.hypot(state.ball.pos.x, state.ball.pos.z);
      return clamp(PLATE_VIEW_SIZE + dist * 0.35, PLATE_VIEW_SIZE, 22);
    },
    dispose: () => view.dispose(),
  };
}

export function createSipaBall(ctx: SceneContext, role: Role): GameScene {
  return role === 'it' ? createKickDerby(ctx) : createFiveVFiveMatch(ctx);
}
