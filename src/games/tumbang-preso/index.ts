import type { InputCommand, Role, Vec2 } from '../../core/types';
import type { GameScene, SceneContext } from '../../core/scene-manager';
import { disposeObject } from '../../core/scene-manager';
import { TayaBrain, ThrowerBrain } from './ai';
import {
  createTumbangState, FIELD, MAX_LEVEL, PLAYER_ID, stepTumbang, TAYA_ID, tumbangScore, tumbangStars, type TumbangState,
} from './sim';
import { starLine } from '../../ui/stars';
import { TumbangView } from './view';
import { Footsteps } from '../../core/audio';
import { playFeedback, toastFor } from './feedback';
import { OcclusionCutout } from '../../entities/occlusion-cutout';

const AI_IDS = ['ai-1', 'ai-2'];
/** As taya you face three computer throwers. */
const TAYA_AI_IDS = ['ai-1', 'ai-2', 'ai-3'];

function throwerGoal(state: TumbangState): string {
  const player = state.throwers.find((t) => t.id === PLAYER_ID);
  if (player?.slipper.state === 'ground') {
    return state.can.upright ? 'Slipper out there. Wait for a chance!' : 'Go get your slipper!';
  }
  if (player && player.pos.z < FIELD.throwLineZ) return 'Get back behind the line!';
  return 'Tirahin ang lata! (Hit the can!)';
}

function tayaGoal(state: TumbangState): string {
  if (state.taya.carrying) return 'Bring the can back to its circle!';
  if (!state.can.upright) return 'Ibalik ang lata! (Pick up the can!)';
  return 'Tag throwers past the line!';
}

function statusLines(state: TumbangState, knocksAgainst: number): string[] {
  const level = `Level: ${state.level + 1}${state.level >= MAX_LEVEL ? ' (max)' : ''}`;
  const time = `Time: ${Math.ceil(state.timeLeft)}s`;
  if (state.playerRole === 'taya') {
    return [`Tags: ${state.tags}  ${starLine(tumbangStars(state))}`, `Cans knocked down: ${knocksAgainst}`, level, time,
      tayaGoal(state)];
  }
  return [
    `Score: ${tumbangScore(state)}  ${starLine(tumbangStars(state))}`,
    `Knocks: ${state.knocks} · Safe grabs: ${state.saves}`,
    level,
    time,
    throwerGoal(state),
  ];
}

function resultFor(state: TumbangState, knocksAgainst: number): { headline: string; lines: string[] } {
  const stars = tumbangStars(state);
  if (state.playerRole === 'taya') {
    return {
      headline: stars > 0 ? 'Panalo! (You win!)' : 'Talo! (Not enough tags)',
      lines: [`Throwers tagged: ${state.tags}`, `Cans knocked down: ${knocksAgainst}`, 'Time ran out.'],
    };
  }
  let headline = stars > 0 ? 'Panalo! (You win!)' : 'Talo! (Not enough points)';
  if (state.playerTagged) headline = stars > 0 ? 'Taya ka! (Tagged, but you scored)' : 'Taya ka! (You got tagged)';
  return {
    headline,
    lines: [
      `Cans knocked: ${state.knocks} (x2)`,
      `Safe slipper grabs: ${state.saves}`,
      `Score: ${tumbangScore(state)}`,
      state.playerTagged ? 'The taya tagged you, ending the round early.' : 'Time ran out.',
    ],
  };
}

export function createTumbangPreso(ctx: SceneContext, role: Role): GameScene {
  const asTaya = role === 'it';
  const aiIds = asTaya ? TAYA_AI_IDS : AI_IDS;
  const state = createTumbangState(aiIds, asTaya ? 'taya' : 'thrower');
  const throwers = aiIds.map((id) => new ThrowerBrain(id));
  const taya = asTaya ? null : new TayaBrain();
  const view = new TumbangView(state);
  const steps = new Footsteps(ctx.audio);
  let aim: Vec2 | null = null;
  let finished = false;
  let knocksAgainst = 0;
  let lastSecond = Math.ceil(state.timeLeft);
  const playerPos = (): Vec2 | null =>
    asTaya ? state.taya.pos : state.throwers.find((t) => t.id === PLAYER_ID)?.pos ?? null;

  const cutout = new OcclusionCutout(playerPos).add(...view.props);

  ctx.hud.setHelp(asTaya
    ? 'WASD: move · Touch the fallen can to carry it back · Tag throwers past the line while the can stands · Esc: back'
    : 'WASD: move · Shift: sprint · Space: roll · Hold & release left mouse: throw (release on green!) · Esc: back');

  return {
    id: 'tumbang-preso',
    scene: view.scene,
    cutout,
    viewSize: 10,
    tune: 'game',
    fixedUpdate(dt, input) {
      aim = asTaya ? null : input.aim;
      const inputs: Record<string, InputCommand> = { [TAYA_ID]: taya ? taya.think(state, dt) : input };
      if (!asTaya) inputs[PLAYER_ID] = input;
      for (const b of throwers) inputs[b.id] = b.think(state, dt);
      for (const e of stepTumbang(state, inputs, dt)) {
        if (asTaya && e.kind === 'knocked') knocksAgainst += 1;
        const text = toastFor(e, asTaya);
        if (text) ctx.hud.toast(text);
        playFeedback(ctx, view, state, e);
      }
      const me = playerPos();
      if (me) steps.update(me);
      const second = Math.ceil(state.timeLeft);
      if (second !== lastSecond && second <= 5 && second > 0) ctx.audio.play('tick', 0.6);
      lastSecond = second;
      if (state.over && !finished) {
        finished = true;
        const stars = tumbangStars(state);
        ctx.finishGame({
          gameId: 'tumbang-preso', role, won: stars > 0, score: tumbangScore(state), stars, ...resultFor(state, knocksAgainst),
        });
      }
    },
    frameUpdate(frameDt) {
      view.sync(state, aim, frameDt);
      const mine = state.throwers.find((t) => t.id === PLAYER_ID);
      ctx.hud.setStamina(mine ? mine.stamina.value : null, mine?.stamina.exhausted);
      ctx.hud.setStatus('Tumbang Preso', statusLines(state, knocksAgainst), state.timeLeft < 10);
    },
    cameraFocus: () => {
      // As taya, keep the fallen can in view: it can slide well off-screen.
      if (asTaya && !state.can.upright && !state.taya.carrying) {
        return { x: (state.taya.pos.x + state.can.pos.x) / 2, z: (state.taya.pos.z + state.can.pos.z) / 2 };
      }
      const p = playerPos() ?? { x: 0, z: 0 };
      return { x: p.x * 0.5, z: (p.z + 2) * 0.5 };
    },
    dispose: () => disposeObject(view.scene),
  };
}
