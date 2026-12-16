import type { Role } from '../../core/types';
import type { GameScene, SceneContext } from '../../core/scene-manager';
import { disposeObject } from '../../core/scene-manager';
import { add, scale } from '../../core/vec2';
import { MovementControls } from './movement-controls';
import type { HudActionButton } from '../../ui/hud';
import { BoxerBrain } from './ai';
import { broadcastShot, replayShot } from './camera';
import { playStreetBoxingFeedback } from './feedback';
import { resultFor, roundBanner, statusLines } from './hud-text';
import { KnockdownReplay, replayState, type ReplayStep } from './replay';
import {
  PARRY_COOLDOWN,
  PERKS,
  choosePerk,
  createStreetBoxingState,
  minStaminaFor,
  stepStreetBoxing,
  streetBoxingScore,
  streetBoxingStars,
  type BoxerInput,
  type BoxingEvent,
} from './sim';
import { StreetBoxingView } from './view';

const HOOK_KEYS = ['ShiftLeft', 'ShiftRight'] as const;
const GUARD_KEYS = ['KeyL', 'Space', 'Digit3'] as const;
const BODY_KEYS = ['ControlLeft', 'ControlRight'] as const;
const LEAD_KEYS = ['KeyJ', 'Digit1'] as const;
const REAR_KEYS = ['KeyK', 'Digit2'] as const;
const SKIP_REPLAY_KEYS = ['KeyJ', 'KeyK', 'KeyL', 'Space', 'Enter', 'Digit1', 'Digit2'] as const;

export function createStreetBoxing(ctx: SceneContext, role: Role): GameScene {
  const mode = role === 'it' ? 'gauntlet' : 'bout';
  const state = createStreetBoxingState(mode);
  const view = new StreetBoxingView(state);
  const brain = new BoxerBrain(mode === 'gauntlet' ? 2026 : 1337);

  let pendingLead = false;
  let pendingRear = false;
  const movement = new MovementControls(ctx);
  let hudGuardHeld = false;
  let hudHookHeld = false;
  let hudBodyHeld = false;
  let hudLeadHeld = false;
  let hudRearHeld = false;
  let finished = false;
  const replay = new KnockdownReplay();
  /** Latest replay step, for the camera and HUD. */
  let replayView: ReplayStep = { stage: 'done' };
  /** Cut the camera straight back to the live shot on the next frame. */
  let cutBack = false;
  let banner: string | null = null;
  let lastSecond = Math.ceil(state.timeLeft);

  const feedback = (events: BoxingEvent[]) => {
    for (const e of events) {
      if (e.kind === 'bell' || e.kind === 'getup') cutBack = true;
      playStreetBoxingFeedback(ctx, view, state, e);
    }
  };

  const pickPerk = (index: number) => {
    hudGuardHeld = false;
    feedback(choosePerk(state, index));
  };

  const perkButtons = (): HudActionButton[] =>
    state.perkOffer.map((perk, i) => ({
      id: `perk-${i}`,
      label: PERKS[perk].label,
      hint: PERKS[perk].hint,
      keyLabel: `${i + 1}`,
      accent: '#ffd23f',
      cooldown: 0,
      active: false,
      disabled: false,
      onTrigger: () => pickPerk(i),
    }));

  const getUpButtons = (): HudActionButton[] =>
    (['J', 'K', 'Space'] as const).map((key, i) => ({
      id: `getup-${i}`,
      label: 'Get Up!',
      hint: 'Mash!',
      keyLabel: key,
      accent: '#4ade80',
      cooldown: 0,
      active: false,
      disabled: false,
      onTrigger: () => {
        pendingLead = true;
      },
    }));

  const hookHeld = () => hudHookHeld || ctx.held(...HOOK_KEYS);
  /** Set when Space / L skipped a replay: the guard reads as up until that key is released, so the skip isn't a get-up mash. */
  let guardLatched = false;
  const guardHeld = () => {
    if (guardLatched && ctx.held(...GUARD_KEYS)) return false;
    guardLatched = false;
    return hudGuardHeld || ctx.held(...GUARD_KEYS);
  };
  const bodyHeld = () => hudBodyHeld || ctx.held(...BODY_KEYS);
  const releaseHolds = () => {
    movement.reset();
    hudGuardHeld = false;
    hudHookHeld = false;
    hudBodyHeld = false;
    hudLeadHeld = false;
    hudRearHeld = false;
  };

  const fightButtons = (): HudActionButton[] => {
    const me = state.player;
    const busy = state.phase !== 'fighting' || me.down || me.staggerTimer > 0 || state.over;
    const atk = me.attack;
    const attackCd = atk ? Math.max(0, atk.timer / (atk.windupTime + atk.recoveryTime)) : 0;
    // What each hand would throw right now, given the held modifiers.
    const modKind = hookHeld() || me.slipTimer > 0 ? 'hook' : guardHeld() ? 'uppercut' : null;
    const handButton = (hand: 'lead' | 'rear'): HudActionButton => {
      const kind = modKind ?? (hand === 'lead' ? 'jab' : 'straight');
      return {
        id: hand,
        // Labels stay fixed: changing one rebuilds the buttons and would drop a held touch's release.
        label: hand === 'lead' ? 'Lead' : 'Rear',
        hint: hand === 'lead' ? 'Jab' : 'Straight',
        keyLabel: hand === 'lead' ? 'J' : 'K',
        accent: hand === 'lead' ? '#38bdf8' : '#ff6b35',
        cooldown: atk?.hand === hand ? attackCd : 0,
        active: atk?.hand === hand,
        disabled: busy || me.stamina < minStaminaFor(kind),
        onTrigger: () => {
          if (state.over) return;
          if (hand === 'lead') pendingLead = hudLeadHeld = true;
          else pendingRear = hudRearHeld = true;
        },
        // Keep holding to charge a haymaker.
        onRelease: () => {
          if (hand === 'lead') hudLeadHeld = false;
          else hudRearHeld = false;
        },
      };
    };

    return [
      ...movement.buttons(busy),
      handButton('lead'),
      handButton('rear'),
      {
        id: 'hook',
        label: 'Hook',
        hint: 'Hold + punch',
        keyLabel: 'Shift',
        accent: '#ff4fa3',
        cooldown: 0,
        active: hookHeld(),
        disabled: busy,
        onTrigger: () => {
          if (!state.over) hudHookHeld = true;
        },
        onRelease: () => {
          hudHookHeld = false;
        },
      },
      {
        id: 'body',
        label: 'Body',
        hint: 'Hold + punch',
        keyLabel: 'Ctrl',
        accent: '#a3e635',
        cooldown: 0,
        active: bodyHeld(),
        disabled: busy,
        onTrigger: () => {
          if (!state.over) hudBodyHeld = true;
        },
        onRelease: () => {
          hudBodyHeld = false;
        },
      },
      {
        id: 'guard',
        // Labels stay fixed: changing one rebuilds the buttons and would drop a held touch's release.
        label: 'Guard',
        hint: 'Tap to parry',
        keyLabel: 'Space',
        accent: '#ffd23f',
        cooldown: me.guarding ? 0 : Math.min(1, me.parryCooldown / PARRY_COOLDOWN),
        active: me.guarding || me.parryTimer > 0,
        disabled: busy,
        onTrigger: () => {
          if (!state.over) hudGuardHeld = true;
        },
        onRelease: () => {
          hudGuardHeld = false;
        },
      },
    ];
  };

  const finishIfOver = () => {
    if (!state.over || finished || replay.active) return;
    finished = true;
    releaseHolds();
    ctx.hud.setActionButtons(null);
    const res = resultFor(state);
    ctx.finishGame({
      gameId: 'street-boxing',
      role,
      won: state.won,
      headline: res.headline,
      lines: res.lines,
      score: streetBoxingScore(state),
      stars: streetBoxingStars(state),
    });
  };

  const endReplay = () => {
    const wasPlayback = replayView.stage === 'playback';
    replay.skip();
    replayView = { stage: 'done' };
    // Back to the live knockdown: fighters straight to their real pose, camera cuts back.
    view.snapPose(state);
    cutBack = wasPlayback;
    // A skip press must not also count as a punch or a get-up mash.
    pendingLead = false;
    pendingRear = false;
    movement.reset();
    guardLatched = true;
    if (state.knockdown?.who === 'player') ctx.hud.toast('Tap Get Up or mash J / K / Space!');
    finishIfOver();
  };

  const stepReplay = (frameDt: number) => {
    const next = replay.step(frameDt);
    if (next.stage === 'done') {
      endReplay();
      return;
    }
    replayView = next;
    if (replayView.stage === 'live') {
      view.sync(state, frameDt);
      return;
    }
    const shown = replayState(state, replayView.frame);
    if (replayView.cut) {
      view.snapPose(shown);
      ctx.hud.toast('REPLAY');
    }
    for (const e of replayView.events) view.replayEvent(e);
    view.sync(shown, replayView.viewDt);
  };

  const skipButton = (): HudActionButton[] => [
    {
      id: 'skip-replay',
      label: 'Skip Replay',
      hint: 'Tap to skip',
      keyLabel: 'J',
      accent: '#e5e7eb',
      cooldown: 0,
      active: false,
      disabled: !replay.canSkip,
      onTrigger: () => {
        if (replay.canSkip) endReplay();
      },
    },
  ];

  const buildActionButtons = (): HudActionButton[] => {
    const special = replay.active
      ? skipButton()
      : state.phase === 'perk-choice'
        ? perkButtons()
        : state.phase === 'knockdown' && state.knockdown?.who === 'player'
          ? getUpButtons()
          : null;
    if (special) {
      releaseHolds(); // the hold buttons are being replaced; their releases would never arrive
      return special;
    }
    return fightButtons();
  };

  window.addEventListener('blur', releaseHolds);
  ctx.hud.setHelp(
    'A/D step · W/S circle · Double-tap to slip · Hold heavy punch for Haymaker · Guard + punch for Uppercut · Guard + Body for low guard · Tap Guard to parry',
  );
  ctx.hud.setActionButtons(buildActionButtons());

  return {
    id: 'street-boxing',
    scene: view.scene,
    onPause: releaseHolds,
    viewSize: 9.2,
    tune: 'game',

    fixedUpdate(dt) {
      // The fight holds still while a knockdown replays (and a fight-ending one waits to finish).
      if (replay.active) return;
      if (state.over) {
        finishIfOver();
        return;
      }

      const playerIn: BoxerInput = {
        ...movement.sample(),
        lead: pendingLead,
        rear: pendingRear,
        hookMod: hookHeld(),
        bodyMod: bodyHeld(),
        leadHeld: hudLeadHeld || ctx.held(...LEAD_KEYS),
        rearHeld: hudRearHeld || ctx.held(...REAR_KEYS),
        guardHeld: guardHeld(),
      };
      pendingLead = false;
      pendingRear = false;

      const wasFighting = state.phase === 'fighting';
      const events = stepStreetBoxing(state, playerIn, brain.decide(state, dt), dt);
      feedback(events);
      // Keep footage only of continuous fighting, so a replay never shows a count or a position reset.
      if (wasFighting) replay.record(state, events, dt);
      else replay.clear();
      if (events.some((e) => e.kind === 'knockdown') && replay.start()) {
        releaseHolds();
        return;
      }

      const sec = Math.ceil(state.timeLeft);
      if (state.phase === 'fighting' && sec !== lastSecond && sec <= 5 && sec > 0) {
        ctx.audio.play('tick', 0.55);
      }
      lastSecond = sec;
      finishIfOver();
    },

    frameUpdate(frameDt) {
      if (replay.active) {
        if (replay.canSkip && ctx.pressed(...SKIP_REPLAY_KEYS)) endReplay();
        else stepReplay(frameDt); // syncs the view itself
      }
      if (!replay.active) {
        if (!state.over) {
          if (state.phase === 'perk-choice') {
            if (ctx.pressed('Digit1', 'KeyJ')) pickPerk(0);
            else if (ctx.pressed('Digit2', 'KeyK')) pickPerk(1);
            else if (ctx.pressed('Digit3', 'KeyL')) pickPerk(2);
          } else {
            if (state.phase === 'fighting' && state.player.staggerTimer <= 0) movement.readPresses();
            else movement.reset();
            if (ctx.pressed(...LEAD_KEYS)) pendingLead = true;
            if (ctx.pressed(...REAR_KEYS)) pendingRear = true;
          }
        }
        view.sync(state, frameDt);
      }

      const nextBanner = replay.active ? null : roundBanner(state);
      if (banner !== nextBanner) {
        banner = nextBanner;
        ctx.hud.setBanner(banner);
      }
      ctx.hud.setStatus(
        mode === 'gauntlet' ? 'Street Boxing · Gauntlet' : 'Street Boxing · 1v1 Bout',
        statusLines(state, replay.active),
        state.phase === 'fighting' && state.timeLeft <= 8 && !state.over,
      );
      if (replay.active || !state.over) {
        ctx.hud.setActionButtons(buildActionButtons());
      }
    },

    cameraFocus() {
      return scale(add(state.player.pos, state.opponent.pos), 0.5);
    },

    cameraRig(aspect) {
      if (replay.active && replayView.stage === 'playback') {
        const { frame, progress, cut } = replayView;
        return replayShot(replayState(state, frame), aspect, progress, cut);
      }
      const shot = broadcastShot(state, aspect);
      if (cutBack) {
        cutBack = false;
        return { ...shot, cut: true };
      }
      return shot;
    },

    dispose() {
      window.removeEventListener('blur', releaseHolds);
      releaseHolds();
      ctx.hud.setActionButtons(null);
      ctx.hud.setBanner(null);
      disposeObject(view.scene);
    },
  };
}
