import type { InputCommand, Vec2 } from '../../../core/types';
import type { GameScene, SceneContext } from '../../../core/scene-manager';
import { disposeObject } from '../../../core/scene-manager';
import { Footsteps } from '../../../core/audio';
import { OcclusionCutout } from '../../../entities/occlusion-cutout';
import { starLine } from '../../../ui/stars';
import { MAX_LEVEL } from '../sim';
import { PLAYER_LOOK, RUMBLE_RIVAL_LOOKS } from '../looks';
import { SipaView, type SipaFrame } from '../view';
import { RumbleAiBrain } from './ai';
import { playRumbleFeedback, rumbleToastFor } from './feedback';
import {
  actorById, aliveActors, createRumbleState, pickTarget, PLAYER_ID, RIVALS, RUMBLE_COURT, rumbleScore, rumbleStars,
  stepRumble, type RumbleState,
} from './sim';

const BASE_VIEW_SIZE = 12;

function ordinal(n: number): string {
  return ['1st', '2nd', '3rd', '4th', '5th', '6th'][n - 1] ?? `${n}th`;
}

function frameOf(s: RumbleState): SipaFrame {
  return {
    actors: s.actors.map((a) => ({ id: a.id, pos: a.pos, vel: a.vel, sprinting: a.sprinting, benched: !a.alive })),
    sipa: s.sipa,
    wind: s.wind,
    bounds: RUMBLE_COURT,
  };
}

function statusLines(s: RumbleState): string[] {
  const left = aliveActors(s).length;
  const turn = actorById(s, s.sipa.turn);
  const mine = s.sipa.turn === PLAYER_ID;
  const goal = s.sipa.state === 'serve'
    ? (mine ? 'Your serve! Get under it (1/2 Set)' : `${turn?.name ?? '?'} is serving...`)
    : mine
      ? (s.sipa.touches === 0 ? 'Your turn! 1/2 Set — pop it up to yourself!' : 'Your turn! 2/2 Pass — aim at a player!')
      : `${turn?.name ?? '?'}'s turn — be ready for a pass!`;
  const secs = Math.floor(s.elapsed);
  return [
    `Players left: ${left}/${s.actors.length}  ${starLine(rumbleStars(left <= 3 ? left : null))}`,
    `Turn: ${mine ? 'Ikaw (you)' : turn?.name ?? '?'}`,
    `Wind Lv.${s.windLevel + 1}${s.windLevel >= MAX_LEVEL ? ' (max)' : ''} · Time: ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`,
    goal,
  ];
}

function resultFor(s: RumbleState): { headline: string; lines: string[] } {
  const place = s.playerPlace ?? s.actors.length;
  const outOrder = s.actors
    .filter((a) => a.place !== null && a.place > place)
    .sort((a, b) => (b.place ?? 0) - (a.place ?? 0))
    .map((a) => a.name);
  return {
    headline: s.won ? 'Panalo! Last one standing!' : `Talo! You placed ${ordinal(place)} of ${s.actors.length}`,
    lines: [
      `Place: ${ordinal(place)} of ${s.actors.length}`,
      outOrder.length > 0 ? `You outlasted: ${outOrder.join(', ')}` : 'You were the first one out.',
      `Lasted ${Math.floor(s.elapsed)}s · Wind reached Lv.${s.windLevel + 1}`,
      'Top 3 earns stars: 3rd ★, 2nd ★★, win ★★★',
    ],
  };
}

/** Sipa Royal Rumble: six players on the barangay basketball court; drop it on your turn and you're out. */
export function createSipaRumble(ctx: SceneContext): GameScene {
  const state = createRumbleState();
  const brains = RIVALS.map((r, i) => [r.id, new RumbleAiBrain(r.id, 300 + i * 17)] as const);
  const view = new SipaView('basketball', [
    { id: PLAYER_ID, look: PLAYER_LOOK, label: 'Ikaw' },
    ...RIVALS.map((r) => ({ id: r.id, look: RUMBLE_RIVAL_LOOKS[r.id], label: r.name })),
  ]);
  const player = actorById(state, PLAYER_ID)!;
  const steps = new Footsteps(ctx.audio);
  const cutout = new OcclusionCutout(() => player.pos).add(...view.props);
  let lastMove: Vec2 = { x: 0, z: 0 };
  let finished = false;

  ctx.hud.setHelp('WASD: move & aim · Shift: sprint · Space / E / Click: 2 kicks per turn (1st sets, 2nd passes to who you aim at) · Esc: back');

  return {
    id: 'sipa',
    scene: view.scene,
    cutout,
    viewSize: BASE_VIEW_SIZE,
    tune: 'game',
    fixedUpdate(dt, input) {
      lastMove = input.move;
      const inputs: Record<string, InputCommand> = { [PLAYER_ID]: input };
      for (const [id, brain] of brains) inputs[id] = brain.think(state, dt);

      for (const e of stepRumble(state, inputs, dt)) {
        const text = rumbleToastFor(e, state);
        if (text) ctx.hud.toast(text);
        playRumbleFeedback(ctx, view, state, e);
      }
      steps.update(player.pos);

      if (state.over && !finished) {
        finished = true;
        ctx.finishGame({
          gameId: 'sipa',
          role: 'rumble',
          won: state.won,
          score: rumbleScore(state.playerPlace),
          stars: rumbleStars(state.playerPlace),
          ...resultFor(state),
        });
      }
    },
    frameUpdate(frameDt) {
      const { sipa } = state;
      view.setTurn(state.over ? null : sipa.turn);
      const aiming = !state.over && sipa.state === 'air' && sipa.turn === PLAYER_ID && sipa.touches === 1;
      view.setAimTarget(aiming ? pickTarget(state, player, lastMove)?.id ?? null : null);
      view.sync(frameOf(state), frameDt);
      ctx.hud.setStamina(player.stamina.value, player.stamina.exhausted);
      ctx.hud.setStatus('Sipa Rumble', statusLines(state), aliveActors(state).length <= 3);
    },
    cameraFocus: () => ({
      x: player.pos.x * 0.55 + state.sipa.pos.x * 0.45,
      z: player.pos.z * 0.55 + state.sipa.pos.z * 0.45,
    }),
    cameraViewSize: () => {
      // Zoom out to keep you and the sipa on screen.
      const spread = Math.hypot(player.pos.x - state.sipa.pos.x, player.pos.z - state.sipa.pos.z);
      return Math.min(20, Math.max(BASE_VIEW_SIZE, spread * 1.1 + 5));
    },
    dispose: () => disposeObject(view.scene),
  };
}
