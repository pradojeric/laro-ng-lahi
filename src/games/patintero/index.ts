import { IDLE_INPUT, type InputCommand, type Role } from '../../core/types';
import type { GameScene, SceneContext } from '../../core/scene-manager';
import { disposeObject } from '../../core/scene-manager';
import { clamp } from '../../core/vec2';
import { GuardBrain } from './ai';
import { GuardControl } from './guard-control';
import { RunnerBrain } from './runner-ai';
import {
  createPatinteroState, MAX_LEVEL, patinteroScore, patinteroStars, RUNNER_ID, stepPatintero,
  type PatinteroEvent, type PatinteroState,
} from './sim';
import { PatinteroView } from './view';
import { starLine } from '../../ui/stars';
import { Footsteps } from '../../core/audio';
import { OcclusionCutout } from '../../entities/occlusion-cutout';

const RUNNER_TOASTS: Partial<Record<PatinteroEvent, string>> = {
  tagged: 'Tagged! Back to home.',
  turned: 'You made it! Now run back home.',
  scored: '+1 point! The guards get faster.',
};

const GUARD_TOASTS: Partial<Record<PatinteroEvent, string>> = {
  tagged: 'Huli! +1 tag. The runner gets trickier.',
  turned: 'The runner reached the far end!',
  scored: 'The runner made it home.',
};

/**
 * A keyboard press moves diagonally on screen, so only ~0.7 of it lands on a guard's axis.
 * Scale it back up so the player's guard is as quick as the computer's.
 */
const guardInput = (input: InputCommand): InputCommand => ({
  ...IDLE_INPUT,
  move: { x: clamp(input.move.x * Math.SQRT2, -1, 1), z: clamp(input.move.z * Math.SQRT2, -1, 1) },
});

function statusLines(state: PatinteroState): string[] {
  const level = `Level: ${state.level + 1}${state.level >= MAX_LEVEL ? ' (max)' : ''}`;
  const time = `Time: ${Math.ceil(state.timeLeft)}s`;
  if (state.playerRole === 'guard') {
    return [`Tags: ${state.tags}  ${starLine(patinteroStars(state))}`, level, `Runner's round trips: ${state.score}`, time,
      'Bantay! Tag the runner'];
  }
  return [
    `Points: ${state.score}  ${starLine(patinteroStars(state))}`,
    level,
    `Lives: ${'♥'.repeat(Math.max(0, state.lives))}`,
    time,
    state.phase === 'going' ? 'Takbo! Reach the far end' : 'Balik! Run back home',
  ];
}

export function createPatintero(ctx: SceneContext, role: Role): GameScene {
  const asGuard = role === 'it';
  const state = createPatinteroState(asGuard ? 'guard' : 'runner');
  const brains = state.guards.map((g, i) => new GuardBrain(g.id, (i % 3) * 0.06));
  const runner = asGuard ? new RunnerBrain() : null;
  const control = asGuard ? new GuardControl() : null;
  const view = new PatinteroView(state);
  const steps = new Footsteps(ctx.audio);
  const toasts = asGuard ? GUARD_TOASTS : RUNNER_TOASTS;
  let controlled: string | null = control ? control.update(state) : null;
  const cutout = new OcclusionCutout(() =>
    (controlled ? state.guards.find((g) => g.id === controlled)?.pos : state.runner) ?? null).add(...view.props);
  let finished = false;
  let time = 0;
  let lastSecond = Math.ceil(state.timeLeft);

  ctx.hud.setHelp(asGuard
    ? 'WASD / arrows: slide along your line · Q: switch guard · Esc: back'
    : 'WASD / arrows: run · Shift: sprint · Space: dodge · Esc: back');

  const feedback = (e: PatinteroEvent): void => {
    const text = toasts[e];
    if (text) ctx.hud.toast(text);
    if (e === 'tagged') {
      ctx.audio.play('tag');
      ctx.fx.shake(asGuard ? 0.35 : 0.55);
      ctx.fx.hitStop(0.15);
      if (asGuard) {
        ctx.audio.play('point');
        ctx.hud.bump();
        ctx.hud.flash('gold');
      } else {
        ctx.hud.flash('danger');
      }
      view.onTagged();
    } else if (e === 'dodged') {
      ctx.audio.play('whoosh', 0.5);
      view.onDodged(state);
    } else if (e === 'turned') {
      ctx.audio.play('pickup', asGuard ? 0.5 : 1);
    } else if (e === 'scored') {
      if (asGuard) {
        ctx.audio.play('thud');
        return;
      }
      ctx.audio.play('point');
      ctx.hud.bump();
      ctx.hud.flash('gold');
      view.onScored(state);
    }
  };

  const finish = (): void => {
    const stars = patinteroStars(state);
    const lines = asGuard
      ? [`Tags: ${state.tags}`, `The runner's round trips: ${state.score}`, 'Time ran out.']
      : [`Round trips completed: ${state.score}`, state.lives > 0 ? 'Time ran out.' : 'The guards tagged you three times.'];
    ctx.finishGame({
      gameId: 'patintero',
      role,
      won: stars > 0,
      headline: stars > 0 ? 'Panalo! (You win!)' : 'Talo! (You lose)',
      lines,
      score: patinteroScore(state),
      stars,
    });
  };

  return {
    id: 'patintero',
    scene: view.scene,
    cutout,
    viewSize: 9,
    tune: 'game',
    fixedUpdate(dt, input) {
      const inputs: Record<string, InputCommand> = {};
      if (control) controlled = control.update(state);
      inputs[RUNNER_ID] = runner ? runner.think(state, dt) : input;
      for (const b of brains) inputs[b.guardId] = b.guardId === controlled ? guardInput(input) : b.think(state, dt, controlled);
      for (const e of stepPatintero(state, inputs, dt)) feedback(e);
      const me = controlled ? state.guards.find((g) => g.id === controlled)?.pos : state.runner;
      if (me) steps.update(me);
      const second = Math.ceil(state.timeLeft);
      if (second !== lastSecond && second <= 5 && second > 0) ctx.audio.play('tick', 0.6);
      lastSecond = second;
      if (state.over && !finished) {
        finished = true;
        finish();
      }
    },
    frameUpdate(frameDt) {
      time += frameDt;
      if (control && ctx.pressed('KeyQ')) {
        controlled = control.cycle(state);
        ctx.audio.play('click', 0.6);
      }
      view.sync(state, frameDt, time, controlled);
      ctx.hud.setStamina(asGuard ? null : state.stamina.value, state.stamina.exhausted);
      ctx.hud.setStatus('Patintero', statusLines(state), state.timeLeft < 10);
    },
    cameraFocus: () => ({ x: 0, z: state.runner.z }),
    dispose: () => disposeObject(view.scene),
  };
}
