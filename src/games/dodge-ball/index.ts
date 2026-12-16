import type { Role, Vec2 } from '../../core/types';
import type { GameScene, SceneContext } from '../../core/scene-manager';
import { disposeObject } from '../../core/scene-manager';
import { Footsteps } from '../../core/audio';
import { OcclusionCutout } from '../../entities/occlusion-cutout';
import { starLine } from '../../ui/stars';
import type { HudActionButton } from '../../ui/hud';
import { DodgerBrain, ThrowerBrain } from './ai';
import { playDodgeBallFeedback } from './feedback';
import {
  createDodgeBallState,
  dodgeBallScore,
  dodgeBallStars,
  EVASION_SPEC,
  NORTH_THROWER_ID,
  PLAYER_DODGER_ID,
  SOUTH_THROWER_ID,
  stepDodgeBall,
  THROW_SPEC,
  type ActionSlot,
  type DodgeBallInput,
  type DodgeBallState,
} from './sim';
import { DodgeBallView } from './view';

function hearts(n: number): string {
  return '♥'.repeat(Math.max(0, n)) + '♡'.repeat(Math.max(0, 3 - n));
}

function statusLines(state: DodgeBallState): string[] {
  const time = `Time: ${Math.ceil(state.timeLeft)}s`;
  if (state.playerRole === 'dodger') {
    const me = state.dodgers.find((d) => d.id === PLAYER_DODGER_ID);
    const incoming = state.ball.phase === 'winding' || state.ball.phase === 'flying'
      ? (state.ball.kind === 'high' ? 'Incoming: HIGH — Duck!' : state.ball.kind === 'low' ? 'Incoming: LOW — Jump!' : 'Incoming: FASTBALL — Dash!')
      : 'Watch the throwers on both lines!';
    return [
      `Lives: ${hearts(me?.lives ?? 0)}  ${starLine(dodgeBallStars({ ...state, won: true }))}`,
      `Clean Dodges: ${state.cleanDodges} · Streak: ${state.dodgeStreak}`,
      time,
      incoming,
    ];
  }

  const alive = state.dodgers.filter((d) => !d.out).length;
  const holding = state.ball.phase === 'held' && state.ball.holderId === SOUTH_THROWER_ID;
  const cue = holding
    ? 'Your ball! Pick High, Low, or Fastball.'
    : state.ball.phase === 'winding' && state.ball.holderId === SOUTH_THROWER_ID
      ? 'Throwing...'
      : 'Partner has the ball — get ready to catch!';
  return [
    `Dodgers Left: ${alive} / ${state.dodgers.length} · Hits: ${state.hitsLanded}`,
    time,
    cue,
  ];
}

function resultFor(state: DodgeBallState): { headline: string; lines: string[] } {
  if (state.playerRole === 'dodger') {
    const lives = state.dodgers.find((d) => d.id === PLAYER_DODGER_ID)?.lives ?? 0;
    return {
      headline: state.won ? 'Panalo! (You survived!)' : 'Tama ka! (Eliminated)',
      lines: [
        `Lives remaining: ${lives} / 3`,
        `Clean dodges: ${state.cleanDodges} (best streak ${state.bestStreak})`,
        `Score: ${dodgeBallScore(state)}`,
      ],
    };
  }
  return {
    headline: state.won ? 'Panalo! (All dodgers out!)' : 'Time up! (Dodgers survived)',
    lines: [
      `Dodgers eliminated: ${state.eliminations} / ${state.dodgers.length}`,
      `Total hits landed: ${state.hitsLanded}`,
      `Score: ${dodgeBallScore(state)}`,
    ],
  };
}

export function createDodgeBall(ctx: SceneContext, role: Role): GameScene {
  const asThrower = role === 'it';
  const state = createDodgeBallState(asThrower ? 'thrower' : 'dodger');
  const view = new DodgeBallView(state);
  const steps = new Footsteps(ctx.audio);

  const throwerBrains = asThrower
    ? [new ThrowerBrain(NORTH_THROWER_ID)]
    : [new ThrowerBrain(SOUTH_THROWER_ID), new ThrowerBrain(NORTH_THROWER_ID)];

  const dodgerBrains = state.dodgers
    .filter((d) => !d.isPlayer)
    .map((d, i) => new DodgerBrain(d.id, i + 1));

  let pendingTrigger: ActionSlot | null = null;
  let aim: Vec2 | null = null;
  let finished = false;
  let lastSecond = Math.ceil(state.timeLeft);

  const triggerSlot = (slot: ActionSlot): void => {
    if (state.over) return;
    pendingTrigger = slot;
  };

  const playerPos = (): Vec2 | null => {
    if (asThrower) return state.throwers.find((t) => t.id === SOUTH_THROWER_ID)?.pos ?? null;
    return state.dodgers.find((d) => d.id === PLAYER_DODGER_ID)?.pos ?? null;
  };

  const cutout = new OcclusionCutout(playerPos).add(...view.props);

  const buildActionButtons = (): HudActionButton[] => {
    if (!asThrower) {
      const me = state.dodgers.find((d) => d.id === PLAYER_DODGER_ID);
      const disabled = !me || me.out || state.over;
      return [
        {
          id: 'duck',
          label: 'Duck',
          hint: 'Under High',
          keyLabel: 'Q',
          accent: '#e63946',
          cooldown: me ? me.cooldowns.duck / EVASION_SPEC.duck.cooldown : 0,
          active: me?.evasion === 'duck',
          disabled,
          onTrigger: () => triggerSlot('slot1'),
        },
        {
          id: 'jump',
          label: 'Jump',
          hint: 'Over Low',
          keyLabel: 'Space',
          accent: '#2ec4b6',
          cooldown: me ? me.cooldowns.jump / EVASION_SPEC.jump.cooldown : 0,
          active: me?.evasion === 'jump',
          disabled,
          onTrigger: () => triggerSlot('slot2'),
        },
        {
          id: 'dash',
          label: 'Dash',
          hint: 'Evade Fast',
          keyLabel: 'E',
          accent: '#f4a21d',
          cooldown: me ? me.cooldowns.dash / EVASION_SPEC.dash.cooldown : 0,
          active: me?.evasion === 'dash',
          disabled,
          onTrigger: () => triggerSlot('slot3'),
        },
      ];
    }

    const me = state.throwers.find((t) => t.id === SOUTH_THROWER_ID);
    const hasBall = state.ball.phase === 'held' && state.ball.holderId === SOUTH_THROWER_ID;
    const winding = state.ball.phase === 'winding' && state.ball.holderId === SOUTH_THROWER_ID;
    const disabled = !me || !hasBall || state.over;
    return [
      {
        id: 'high-throw',
        label: 'High Throw',
        hint: 'Beats Jump',
        keyLabel: 'Q',
        accent: '#e63946',
        cooldown: me ? me.cooldowns.high / THROW_SPEC.high.cooldown : 0,
        active: winding && state.ball.kind === 'high',
        disabled,
        onTrigger: () => triggerSlot('slot1'),
      },
      {
        id: 'low-throw',
        label: 'Low Throw',
        hint: 'Beats Duck',
        keyLabel: 'Space',
        accent: '#2ec4b6',
        cooldown: me ? me.cooldowns.low / THROW_SPEC.low.cooldown : 0,
        active: winding && state.ball.kind === 'low',
        disabled,
        onTrigger: () => triggerSlot('slot2'),
      },
      {
        id: 'fastball',
        label: 'Fastball',
        hint: 'Power Shot',
        keyLabel: 'E',
        accent: '#f4a21d',
        cooldown: me ? me.cooldowns.fast / THROW_SPEC.fast.cooldown : 0,
        active: winding && state.ball.kind === 'fast',
        disabled,
        onTrigger: () => triggerSlot('slot3'),
      },
    ];
  };

  ctx.hud.setHelp(
    asThrower
      ? 'A/D or Arrows: strafe · Mouse: aim · Q / Space / E (or buttons): High, Low, Fastball · Esc: pause'
      : 'WASD / Arrows: move · Q / Space / E (or buttons): Duck, Jump, Dash · Esc: pause',
  );
  ctx.hud.setActionButtons(buildActionButtons());

  return {
    id: 'dodge-ball',
    scene: view.scene,
    cutout,
    viewSize: 11.5,
    tune: 'game',

    fixedUpdate(dt, input) {
      aim = asThrower ? input.aim : null;
      const trigger = pendingTrigger;
      pendingTrigger = null;

      const playerInput: DodgeBallInput = { ...input, trigger };
      const inputs: Record<string, DodgeBallInput> = {};

      if (asThrower) {
        inputs[SOUTH_THROWER_ID] = playerInput;
      } else {
        inputs[PLAYER_DODGER_ID] = playerInput;
      }

      for (const b of throwerBrains) inputs[b.id] = b.think(state, dt);
      for (const b of dodgerBrains) inputs[b.id] = b.think(state, dt);

      for (const e of stepDodgeBall(state, inputs, dt)) {
        playDodgeBallFeedback(ctx, view, state, e);
      }

      const me = playerPos();
      if (me) steps.update(me);

      const second = Math.ceil(state.timeLeft);
      if (second !== lastSecond && second <= 5 && second > 0) ctx.audio.play('tick', 0.6);
      lastSecond = second;

      if (state.over && !finished) {
        finished = true;
        const stars = dodgeBallStars(state);
        ctx.finishGame({
          gameId: 'dodge-ball',
          role,
          won: state.won,
          score: dodgeBallScore(state),
          stars,
          ...resultFor(state),
        });
      }
    },

    frameUpdate(frameDt) {
      if (ctx.pressed('KeyQ', 'Digit1')) triggerSlot('slot1');
      if (ctx.pressed('Space', 'Digit2')) triggerSlot('slot2');
      if (ctx.pressed('KeyE', 'Digit3')) triggerSlot('slot3');

      view.sync(state, frameDt, aim);
      ctx.hud.setStatus(
        asThrower ? 'Dodge Ball · Thrower' : 'Dodge Ball · Dodger',
        statusLines(state),
        state.timeLeft <= 10 && !state.over,
      );
      ctx.hud.setActionButtons(buildActionButtons());
    },

    cameraFocus() {
      const p = playerPos();
      if (!p) return { x: 0, z: 0 };
      // Gently follow the player while keeping both baselines readable on screen.
      return { x: p.x * 0.35, z: p.z * 0.32 };
    },

    dispose() {
      ctx.hud.setActionButtons(null);
      disposeObject(view.scene);
    },
  };
}
