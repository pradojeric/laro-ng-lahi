import type { InputCommand, Role, Vec2 } from '../../core/types';
import type { GameScene, SceneContext } from '../../core/scene-manager';
import { disposeObject } from '../../core/scene-manager';
import { Footsteps } from '../../core/audio';
import { OcclusionCutout } from '../../entities/occlusion-cutout';
import { starLine } from '../../ui/stars';
import { DuelAiBrain } from './ai';
import { playFeedback, toastFor } from './feedback';
import {
  AI_ID, boundsFor, createSipaState, MAX_LEVEL, PLAYER_ID, sipaScore, sipaStars, stepSipa, streakMultiplier, TUNING,
  type SipaState,
} from './sim';
import { DUEL_RIVAL_LOOK, PLAYER_LOOK } from './looks';
import { createSipaRumble } from './rumble';
import { SipaView, type SipaFrame } from './view';

const DUEL_VIEW_SIZE = 10.5;

function windLabel(wind: Vec2): string {
  const mag = Math.hypot(wind.x, wind.z);
  if (mag < 0.3) return 'Wind: Calm';
  const dir = Math.abs(wind.x) >= Math.abs(wind.z)
    ? (wind.x > 0 ? '→' : '←')
    : (wind.z > 0 ? '↓' : '↑');
  return `Wind: ${dir} ${mag >= 1.1 ? 'Gusty' : 'Breezy'}`;
}

function statusLines(state: SipaState): string[] {
  const stars = starLine(sipaStars(state));
  const time = `Time: ${Math.ceil(state.timeLeft)}s`;
  if (state.mode === 'duel') {
    const level = `Rival Lv.${state.level + 1}${state.level >= MAX_LEVEL ? ' (max)' : ''}`;
    const touches = state.sipa.sideTouches;
    const yourTurn = state.sipa.state === 'serve'
      ? state.sipa.serveTo === 'player'
      : state.sipa.possessionSide === 'player';
    const touchStatus = yourTurn
      ? (touches === 0 ? 'Your turn! 1/2 Set — pop it up to yourself!' : 'Your turn! 2/2 Pass — aim with WASD!')
      : `Rival's turn: ${touches}/${TUNING.duelKicksPerSide} — get ready for the pass!`;
    const goal = state.sipa.state === 'serve'
      ? (state.sipa.serveTo === 'player' ? 'Get ready to serve (1/2 Set)!' : 'Rival serving...')
      : touchStatus;
    return [
      `You ${state.playerPoints} - ${state.aiPoints} Rival  ${stars}`,
      `First to ${TUNING.duelTarget} · ${yourTurn ? `Your touches: ${touches}/${TUNING.duelKicksPerSide}` : `Rival: ${touches}/${TUNING.duelKicksPerSide}`} · Sweet: ${state.sweetKicks}`,
      `${level} · ${windLabel(state.wind)}`,
      time,
      goal,
    ];
  }
  const hearts = '♥'.repeat(state.lives) + '♡'.repeat(Math.max(0, TUNING.soloLives - state.lives));
  const mult = streakMultiplier(state.streak);
  return [
    `Score: ${state.score}  ${stars}`,
    `Streak: ${state.streak} (x${mult}) · Best: ${state.bestStreak}`,
    `Lives: ${hearts} · ${windLabel(state.wind)}`,
    time,
    state.sipa.state === 'serve' ? 'Get ready! Move into the ring!' : 'Kick on green for Swak bonus!',
  ];
}

function resultFor(state: SipaState): { headline: string; lines: string[] } {
  const stars = sipaStars(state);
  if (state.mode === 'duel') {
    const won = state.playerPoints > state.aiPoints;
    return {
      headline: won ? 'Panalo! (You win the duel!)' : 'Talo! (Rival took the match)',
      lines: [
        `Final score: You ${state.playerPoints} - ${state.aiPoints} Rival`,
        `Sweet-spot kicks: ${state.sweetKicks}`,
        `Longest streak: ${state.bestStreak}`,
        state.timeLeft === 0 ? 'Time ran out.' : `First to ${TUNING.duelTarget} points.`,
      ],
    };
  }
  return {
    headline: stars > 0 ? 'Magaling! (Great keep-up!)' : 'Subok ulit! (Keep practicing!)',
    lines: [
      `Score: ${state.score}`,
      `Best streak: ${state.bestStreak}`,
      `Sweet-spot kicks: ${state.sweetKicks} / ${state.totalKicks}`,
      state.lives <= 0 ? 'Dropped all 3 lives.' : 'Time ran out.',
    ],
  };
}

/** View snapshot of a freestyle or duel state. */
function frameOf(state: SipaState): SipaFrame {
  return {
    actors: state.ai ? [state.player, state.ai] : [state.player],
    sipa: state.sipa,
    wind: state.wind,
    bounds: boundsFor(state.mode),
  };
}

export function createSipa(ctx: SceneContext, role: Role): GameScene {
  if (role === 'rumble') return createSipaRumble(ctx);
  const mode = role === 'it' ? 'duel' : 'freestyle';
  const state = createSipaState(mode);
  const ai = mode === 'duel' ? new DuelAiBrain() : null;
  const view = new SipaView(mode === 'duel' ? 'street' : 'court', [
    { id: PLAYER_ID, look: PLAYER_LOOK },
    ...(mode === 'duel' ? [{ id: AI_ID, look: DUEL_RIVAL_LOOK }] : []),
  ]);
  const steps = new Footsteps(ctx.audio);
  let finished = false;
  let lastSecond = Math.ceil(state.timeLeft);

  const cutout = new OcclusionCutout(() => state.player.pos).add(...view.props);

  ctx.hud.setHelp(mode === 'duel'
    ? 'WASD: move & aim · Shift: sprint · Space / E / Click: 2 kicks per turn (1st sets, 2nd passes where you aim) · Esc: back'
    : 'WASD: move into the ring · Shift: sprint · Space / E / Click: kick on green for Swak! · Esc: back');

  return {
    id: 'sipa',
    scene: view.scene,
    cutout,
    viewSize: mode === 'duel' ? DUEL_VIEW_SIZE : 9.5,
    tune: 'game',
    fixedUpdate(dt, input) {
      const inputs: Record<string, InputCommand> = { [PLAYER_ID]: input };
      if (ai) inputs[AI_ID] = ai.think(state, dt);

      for (const e of stepSipa(state, inputs, dt)) {
        const text = toastFor(e, mode);
        if (text) ctx.hud.toast(text);
        playFeedback(ctx, view, state, e);
      }

      steps.update(state.player.pos);

      const second = Math.ceil(state.timeLeft);
      if (second !== lastSecond && second <= 5 && second > 0) ctx.audio.play('tick', 0.6);
      lastSecond = second;

      if (state.over && !finished) {
        finished = true;
        const stars = sipaStars(state);
        ctx.finishGame({
          gameId: 'sipa',
          role,
          won: state.won,
          score: sipaScore(state),
          stars,
          ...resultFor(state),
        });
      }
    },
    frameUpdate(frameDt) {
      view.sync(frameOf(state), frameDt);
      ctx.hud.setStamina(state.player.stamina.value, state.player.stamina.exhausted);
      ctx.hud.setStatus('Sipa', statusLines(state), state.timeLeft < 10 || (mode === 'freestyle' && state.lives === 1));
    },
    cameraFocus: () => {
      if (mode === 'duel' && state.ai) {
        // Midpoint of both players, leaning slightly toward the sipa.
        return {
          x: (state.player.pos.x + state.ai.pos.x) * 0.35 + state.sipa.pos.x * 0.3,
          z: (state.player.pos.z + state.ai.pos.z) * 0.35 + state.sipa.pos.z * 0.3,
        };
      }
      return {
        x: (state.player.pos.x + state.sipa.pos.x) * 0.32,
        z: (state.player.pos.z + state.sipa.pos.z) * 0.32,
      };
    },
    cameraViewSize: mode === 'duel' && state.ai
      ? () => {
        // Zoom out as the players spread apart so both stay on screen.
        const ai = state.ai!;
        const spread = Math.max(
          Math.hypot(state.player.pos.x - ai.pos.x, state.player.pos.z - ai.pos.z),
          Math.hypot(state.player.pos.x - state.sipa.pos.x, state.player.pos.z - state.sipa.pos.z),
        );
        return Math.min(18, Math.max(DUEL_VIEW_SIZE, spread * 1.05 + 4));
      }
      : undefined,
    dispose: () => disposeObject(view.scene),
  };
}
