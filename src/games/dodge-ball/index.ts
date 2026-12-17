import type { Role, Vec2 } from '../../core/types';
import type { GameScene, SceneContext } from '../../core/scene-manager';
import { disposeObject } from '../../core/scene-manager';
import { Footsteps } from '../../core/audio';
import { OcclusionCutout } from '../../entities/occlusion-cutout';
import { Match, Charge } from './match';
import type { HudActionButton } from '../../ui/hud';
import { DodgerBrain, ThrowerBrain } from './ai';
import { playDodgeBallFeedback } from './feedback';
import {
  DODGER_LIVES,
  EVASION_SPEC,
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
    const me = state.dodgers.find((d) => d.isPlayer);
    const incoming = state.ball.phase === 'winding' || state.ball.phase === 'flying'
      ? (state.ball.kind === 'high' ? 'Incoming: HIGH — Duck or catch!' : state.ball.kind === 'low' ? 'Incoming: LOW — Jump!' : 'Incoming: FASTBALL — Dash!')
      : 'Watch the throwers on both lines!';
    return [
      `Lives: ${hearts(me?.lives ?? 0)}  Team: ${state.dodgers.reduce((n, d) => n + d.lives, 0)}/${state.dodgers.length * DODGER_LIVES}`,
      `Clean Dodges: ${state.cleanDodges} · Streak: ${state.dodgeStreak}`,
      time,
      incoming,
    ];
  }

  const alive = state.dodgers.filter((d) => !d.out).length;
  const holding = state.ball.phase === 'held' && state.ball.holderId === SOUTH_THROWER_ID;
  const cue = holding
    ? 'Hold to charge · Release to throw'
    : state.ball.phase === 'winding' && state.ball.holderId === SOUTH_THROWER_ID
      ? 'Throwing...'
      : 'Watch the rally';
  return [
    `Dodgers Left: ${alive} / ${state.dodgers.length} · Hits: ${state.hitsLanded}`,
    time,
    cue,
  ];
}

export function createDodgeBall(ctx: SceneContext, role: Role): GameScene {
  const match = new Match(role === 'it' ? 'thrower' : 'dodger');
  let state = match.state;
  let asThrower = state.playerRole === 'thrower';
  const view = new DodgeBallView(state);
  const steps = new Footsteps(ctx.audio);
  const levels = ['Easy', 'Normal', 'Hard'];
  let level = -1;
  let throwerBrains: ThrowerBrain[] = [];
  let dodgerBrains: DodgerBrain[] = [];
  let pending: Pick<DodgeBallInput, 'trigger' | 'charge'> = {};
  const charge = new Charge();
  let keyboard: ActionSlot | null = null;
  let slow = 0;
  let breakTime = 0;
  let aim: Vec2 | null = null;
  let lastSecond = 60;

  function cancel() {
    pending = {};
    keyboard = null;
    charge.cancel();
  }
  window.addEventListener('blur', cancel);
  window.addEventListener('pointercancel', cancel, true);

  function startRound(choice: number) {
    level = choice;
    state = match.state;
    asThrower = state.playerRole === 'thrower';
    throwerBrains = state.throwers.filter(t => !t.isPlayer).map(t => new ThrowerBrain(t.id, level));
    dodgerBrains = state.dodgers.map((d, i) => new DodgerBrain(d.id, i + 1, level));
    aim = null;
    slow = 0;
    cancel();
    ctx.hud.setHelp(asThrower
      ? 'A/D move · Pointer aim · Hold to charge, release to throw'
      : 'WASD move · Follow gold ring · Catch high to revive');
  }

  function triggerSlot(slot: ActionSlot) {
    if (state.over || level < 0) return;
    if (!asThrower) pending = { trigger: slot };
    else if (state.ball.phase === 'held' && state.ball.holderId === SOUTH_THROWER_ID) charge.start(slot);
  }

  function release(slot: ActionSlot) {
    const shot = charge.release(slot);
    if (shot) pending = shot;
  }

  const playerPos = (): Vec2 | null => {
    if (asThrower) return state.throwers.find((t) => t.id === SOUTH_THROWER_ID)?.pos ?? null;
    return state.dodgers.find((d) => d.isPlayer)?.pos ?? null;
  };

  const cutout = new OcclusionCutout(playerPos).add(...view.props);

  const buildActionButtons = (): HudActionButton[] => {
    if (level < 0) return levels.map((label, i) => ({
      id: label, label, keyLabel: String(i + 1), cooldown: 0, active: false,
      disabled: false, onTrigger: () => startRound(i),
    }));
    if (!asThrower) {
      const me = state.dodgers.find((d) => d.isPlayer);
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
        {
          id: 'catch', label: 'Catch', hint: 'High · Revive', keyLabel: 'F', accent: '#368953',
          cooldown: me ? me.cooldowns.catch / EVASION_SPEC.catch.cooldown : 0,
          active: me?.evasion === 'catch', disabled, onTrigger: () => triggerSlot('slot4'),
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
        active: charge.slot === 'slot1' || (winding && state.ball.kind === 'high'),
        disabled,
        onTrigger: () => triggerSlot('slot1'),
        onRelease: () => release('slot1'),
      },
      {
        id: 'low-throw',
        label: 'Low Throw',
        hint: 'Beats Duck',
        keyLabel: 'Space',
        accent: '#2ec4b6',
        cooldown: me ? me.cooldowns.low / THROW_SPEC.low.cooldown : 0,
        active: charge.slot === 'slot2' || (winding && state.ball.kind === 'low'),
        disabled,
        onTrigger: () => triggerSlot('slot2'),
        onRelease: () => release('slot2'),
      },
      {
        id: 'fastball',
        label: 'Fastball',
        hint: 'Power Shot',
        keyLabel: 'E',
        accent: '#f4a21d',
        cooldown: me ? me.cooldowns.fast / THROW_SPEC.fast.cooldown : 0,
        active: charge.slot === 'slot3' || (winding && state.ball.kind === 'fast'),
        disabled,
        onTrigger: () => triggerSlot('slot3'),
        onRelease: () => release('slot3'),
      },
    ];
  };

  ctx.hud.setHelp('Choose difficulty · 1 Easy · 2 Normal · 3 Hard · Enter for Normal');
  ctx.hud.setActionButtons(buildActionButtons());

  // The isometric projection spans both baseline corners diagonally.
  const courtSize = () => Math.max(22, 25 * window.innerHeight / window.innerWidth);

  return {
    id: 'dodge-ball',
    scene: view.scene,
    cutout,
    viewSize: courtSize(),
    cameraViewSize: courtSize,
    tune: 'game',

    fixedUpdate(dt, input) {
      if (level < 0 || match.finished) return;
      if (breakTime > 0) {
        breakTime = Math.max(0, breakTime - dt);
        if (!breakTime) startRound(level);
        return;
      }
      if (slow > 0) {
        slow -= dt;
        dt *= 0.4;
      }
      charge.tick(dt);
      aim = asThrower ? input.aim : null;
      const playerInput = { ...input, ...pending };
      pending = {};
      const inputs: Record<string, DodgeBallInput> = {};
      const controlled = state.dodgers.find(d => d.isPlayer);
      for (const b of throwerBrains) inputs[b.id] = b.think(state, dt);
      for (const b of dodgerBrains) {
        if (b.id !== controlled?.id) inputs[b.id] = b.think(state, dt);
      }
      inputs[controlled?.id ?? SOUTH_THROWER_ID] = playerInput;
      for (const e of stepDodgeBall(state, inputs, dt)) {
        playDodgeBallFeedback(ctx, view, state, e, controlled?.id);
        if (e.kind === 'dodged' && controlled && e.dodgerId === controlled.id &&
            controlled.evasionDuration - controlled.evasionTimer < 0.12) {
          slow = 0.24;
          ctx.hud.toast('Perfect dodge!');
        }
      }
      const me = playerPos();
      if (me) steps.update(me);

      const second = Math.ceil(state.timeLeft);
      if (second !== lastSecond && second <= 5 && second > 0) ctx.audio.play('tick', 0.6);
      lastSecond = second;

      if (state.over) {
        cancel();
        match.advance();
        if (!match.finished) {
          breakTime = 2;
          ctx.hud.toast(state.won ? 'Round won! Switch sides' : 'Round lost! Switch sides');
          return;
        }
        ctx.finishGame({
          gameId: 'dodge-ball', role, won: match.wins === 2, score: match.score, stars: match.stars,
          headline: match.wins === 2 ? 'Panalo!' : 'Talo!',
          lines: [`${levels[level]} · ${match.wins}–${match.losses}`, `Average score: ${match.score}`],
        });
      }
    },

    onPause: cancel,
    frameUpdate(frameDt) {
      if (match.finished) return;
      if (level < 0) {
        ctx.hud.setStatus('Batuhang Bola', ['Choose difficulty', '2 throwers vs 5 dodgers · First to two wins']);
        if (ctx.pressed('Digit1')) startRound(0);
        else if (ctx.pressed('Digit2', 'Enter')) startRound(1);
        else if (ctx.pressed('Digit3')) startRound(2);
      } else if (!breakTime) {
        const keys = [['KeyQ','Digit1'], ['Space','Digit2'], ['KeyE','Digit3'], ['KeyF','Digit4']];
        keys.forEach((codes, i) => {
          const slot = (['slot1','slot2','slot3','slot4'] as const)[i];
          if (asThrower && i === 3) return;
          if (ctx.pressed(...codes) && !charge.slot) {
            triggerSlot(slot);
            if (charge.slot) keyboard = slot;
          }
          if (keyboard === slot && !ctx.held(...codes)) {
            release(slot);
            keyboard = null;
          }
        });
        const lines = statusLines(state);
        if (charge.slot) lines[2] = `Power ${Math.round(charge.power * 100)}% · Release to throw`;
        ctx.hud.setStatus(`R${1 + match.wins + match.losses} · ${match.wins}–${match.losses} · ${asThrower ? 'Thrower' : 'Dodger'}`, lines, state.timeLeft <= 10);
      } else {
        ctx.hud.setStatus(`Match · ${match.wins}–${match.losses}`, [`Next up: ${match.state.playerRole}`]);
      }
      view.sync(state, slow > 0 ? frameDt * 0.4 : frameDt, aim, charge.power);
      ctx.hud.setActionButtons(breakTime ? null : buildActionButtons());
    },

    cameraFocus() {
      return { x: 0, z: 0 };
    },

    dispose() {
      window.removeEventListener('blur', cancel);
      window.removeEventListener('pointercancel', cancel, true);
      ctx.hud.setActionButtons(null);
      disposeObject(view.scene);
    },
  };
}
