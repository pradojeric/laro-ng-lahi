import type { Role } from '../../core/types';
import type { GameScene, SceneContext } from '../../core/scene-manager';
import { disposeObject } from '../../core/scene-manager';
import { OcclusionCutout } from '../../entities/occlusion-cutout';
import { starLine } from '../../ui/stars';
import type { HudActionButton } from '../../ui/hud';
import { BoxerBrain } from './ai';
import { broadcastShot } from './camera';
import { playStreetBoxingFeedback } from './feedback';
import {
  PARRY_COOLDOWN,
  PERKS,
  PUNCH_SPEC,
  TIRED_STAMINA,
  choosePerk,
  createStreetBoxingState,
  currentChallengerLabel,
  minStaminaFor,
  stepStreetBoxing,
  streetBoxingScore,
  streetBoxingStars,
  type BoxerInput,
  type BoxingEvent,
  type StreetBoxingState,
} from './sim';
import { StreetBoxingView } from './view';

function barText(cur: number, max: number): string {
  return `${Math.ceil(cur)}/${max}`;
}

function sideName(side: number): string {
  return side < 0 ? 'LEFT' : 'RIGHT';
}

function combatCue(state: StreetBoxingState): string {
  const me = state.player;
  const opp = state.opponent;
  const kd = state.knockdown;
  if (state.over) return state.won ? 'Panalo! Fight over.' : 'Fight over.';
  if (state.phase === 'knockdown' && kd) {
    return kd.who === 'player'
      ? `COUNT ${kd.lastCount}! MASH J / K / Space to get up! (${Math.min(kd.mashes, kd.required)}/${kd.required})`
      : `${state.challenger.name} is down! Count ${kd.lastCount}...`;
  }
  if (state.phase === 'round-break') return `Round ${state.round} complete — next bell soon!`;
  if (state.phase === 'next-challenger') return 'Challenger KO! Next fighter entering...';
  if (state.phase === 'perk-choice') {
    const offer = state.perkOffer.map((p, i) => `${i + 1}: ${PERKS[p].label} (${PERKS[p].hint})`).join(' · ');
    return `Pick a perk — ${offer} · auto in ${Math.ceil(state.phaseTimer)}s`;
  }
  if (me.dazeTimer > 0) return 'DAZED! Back off and guard!';
  if (opp.dazeTimer > 0) return 'Opponent DAZED! Step in — Guard + Straight for an Uppercut!';
  if (opp.staggerTimer > 0) return 'Opponent STAGGERED! Land a Straight!';
  if (me.counterTimer > 0) return 'COUNTER READY! Strike now!';
  const incoming = opp.attack?.phase === 'windup' ? opp.attack : null;
  if (incoming) {
    switch (incoming.kind) {
      case 'straight':
        return 'Incoming STRAIGHT! Slip (A/D) or Parry!';
      case 'hook':
        return `Hook from the ${sideName(incoming.side)}! Slip ${sideName(-incoming.side)} (${incoming.side < 0 ? 'D' : 'A'}) or Parry!`;
      case 'uppercut':
        return 'Incoming UPPERCUT! Jab to interrupt or Parry — slipping won\'t save you!';
      default:
        return 'Incoming JAB! Parry or Guard!';
    }
  }
  if (me.onRopes) return 'On the ropes! Step forward (W) to escape!';
  if (me.guardHeldTime > 1.2) return 'Turtling invites Uppercuts — counter or move!';
  if (me.stamina < TIRED_STAMINA) return 'Tired! Weaker, slower punches — back off to recover.';
  return 'W/S step · A/D slip · J Jab · K Straight · Slip+punch = Hook · Guard+K = Uppercut';
}

function statusLines(state: StreetBoxingState): string[] {
  const modeLine =
    state.mode === 'gauntlet'
      ? `Bout ${state.challengerIndex + 1}/${state.maxRounds}: ${currentChallengerLabel(state.challenger)}`
      : `Round ${state.round}/${state.maxRounds} vs ${currentChallengerLabel(state.challenger)}`;
  const timeLine = `Time: ${Math.ceil(state.timeLeft)}s · Score: ${state.playerPoints}`;
  const combo = state.player.comboCount >= 2 && state.player.comboTimer > 0 ? ` · Combo x${state.player.comboCount}` : '';
  const hpLine = `You: HP ${barText(state.player.hp, state.player.maxHp)} · Stam ${Math.round(state.player.stamina)}%${combo}`;
  const oppLine = `${state.challenger.name}: HP ${barText(state.opponent.hp, state.opponent.maxHp)} · Knockdowns: ${state.opponent.knockdownsTaken}`;
  return [modeLine, `${timeLine}  ${starLine(streetBoxingStars({ ...state, won: true }))}`, hpLine, oppLine, combatCue(state)];
}

function resultFor(state: StreetBoxingState): { headline: string; lines: string[] } {
  const score = streetBoxingScore(state);
  const punches = `Jabs ${state.jabsLanded} · Straights ${state.straightsLanded} · Hooks ${state.hooksLanded} · Uppercuts ${state.uppercutsLanded}`;
  const style = `Parries ${state.parries} · Slip Counters ${state.slipCounters} · Best Combo ${state.bestCombo}`;
  if (state.mode === 'gauntlet') {
    const headline = state.won ? 'Barangay Champion! (Gauntlet Cleared!)' : `Knocked Out on Bout ${state.challengerIndex + 1}`;
    const perks = state.perks.length > 0 ? state.perks.map((p) => PERKS[p].label).join(', ') : 'none';
    return {
      headline,
      lines: [`Challengers defeated: ${state.challengersDefeated} / ${state.maxRounds} · Perks: ${perks}`, punches, `${style} · Score: ${score}`],
    };
  }

  let headline = 'Defeated!';
  if (state.won) {
    if (state.winReason === 'ko') headline = 'Panalo by KO!';
    else if (state.winReason === 'tko') headline = 'Panalo by TKO!';
    else headline = 'Panalo by Decision!';
  } else if (state.winReason === 'time-loss') {
    headline = 'Lost by Decision';
  }
  return {
    headline,
    lines: [`Bout Points: You ${state.playerPoints} — ${state.challenger.name} ${state.opponentPoints} · Knockdowns ${state.knockdownsScored}`, punches, `${style} · Score: ${score}`],
  };
}

export function createStreetBoxing(ctx: SceneContext, role: Role): GameScene {
  const mode = role === 'it' ? 'gauntlet' : 'bout';
  const state = createStreetBoxingState(mode);
  const view = new StreetBoxingView(state);
  const brain = new BoxerBrain(mode === 'gauntlet' ? 2026 : 1337);

  let pendingJab = false;
  let pendingStraight = false;
  let pendingSlip: -1 | 0 | 1 = 0;
  let hudGuardHeld = false;
  let finished = false;
  let lastSecond = Math.ceil(state.timeLeft);

  const playerPos = () => ({ x: state.player.slipDir * 0.35, z: state.player.pos });
  const cutout = new OcclusionCutout(playerPos).add(...view.props);

  const feedback = (events: BoxingEvent[]) => {
    for (const e of events) playStreetBoxingFeedback(ctx, view, state, e);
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
        pendingJab = true;
      },
    }));

  const fightButtons = (): HudActionButton[] => {
    const me = state.player;
    const busy = state.phase !== 'fighting' || me.down || me.staggerTimer > 0 || state.over;
    const guardHeld = hudGuardHeld || ctx.held('KeyL', 'Space', 'Digit3');
    const slipping = me.slipTimer > 0;
    const atk = me.attack;
    const attackCd = atk ? Math.max(0, atk.timer / (atk.windupTime + PUNCH_SPEC[atk.kind].recovery)) : 0;
    const rearKind = slipping ? 'hook' : guardHeld ? 'uppercut' : 'straight';
    const leadKind = slipping ? 'hook' : 'jab';

    return [
      {
        id: 'jab',
        label: 'Jab',
        hint: 'Slip+J: Hook',
        keyLabel: 'J',
        accent: '#38bdf8',
        cooldown: atk?.kind === leadKind ? attackCd : 0,
        active: atk?.kind === 'jab' || atk?.kind === 'hook',
        disabled: busy || me.stamina < minStaminaFor(leadKind),
        onTrigger: () => {
          if (!state.over) pendingJab = true;
        },
      },
      {
        id: 'straight',
        label: 'Straight',
        hint: 'Guard+K: Upper',
        keyLabel: 'K',
        accent: '#ff6b35',
        cooldown: atk?.kind === rearKind ? attackCd : 0,
        active: atk?.kind === 'straight' || atk?.kind === 'uppercut',
        disabled: busy || me.stamina < minStaminaFor(rearKind),
        onTrigger: () => {
          if (!state.over) pendingStraight = true;
        },
      },
      {
        id: 'guard',
        // Labels stay fixed: changing one rebuilds the buttons and would drop a held touch's release.
        label: 'Guard / Parry',
        hint: 'Tap Parry · Hold Guard',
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

  const buildActionButtons = (): HudActionButton[] => {
    const special =
      state.phase === 'perk-choice' ? perkButtons() : state.phase === 'knockdown' && state.knockdown?.who === 'player' ? getUpButtons() : null;
    if (special) {
      hudGuardHeld = false; // the guard button is being replaced; its release would never arrive
      return special;
    }
    return fightButtons();
  };

  ctx.hud.setHelp(
    'W/S: step in/out · A/D: slip · J: Jab · K: Straight · Slip+J/K: Hook · Hold L/Space + K: Uppercut · Tap L/Space: Parry · Esc: pause',
  );
  ctx.hud.setActionButtons(buildActionButtons());

  return {
    id: 'street-boxing',
    scene: view.scene,
    cutout,
    viewSize: 9.2,
    tune: 'game',

    fixedUpdate(dt) {
      if (state.over) return;

      const fwd = (ctx.held('KeyW', 'ArrowUp') ? 1 : 0) - (ctx.held('KeyS', 'ArrowDown') ? 1 : 0);
      const playerIn: BoxerInput = {
        forward: fwd,
        slip: pendingSlip,
        jab: pendingJab,
        straight: pendingStraight,
        guardHeld: hudGuardHeld || ctx.held('KeyL', 'Space', 'Digit3'),
      };
      pendingSlip = 0;
      pendingJab = false;
      pendingStraight = false;

      feedback(stepStreetBoxing(state, playerIn, brain.decide(state, dt), dt));

      const sec = Math.ceil(state.timeLeft);
      if (state.phase === 'fighting' && sec !== lastSecond && sec <= 5 && sec > 0) {
        ctx.audio.play('tick', 0.55);
      }
      lastSecond = sec;

      if (state.over && !finished) {
        finished = true;
        hudGuardHeld = false;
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
      }
    },

    frameUpdate(frameDt) {
      if (!state.over) {
        if (state.phase === 'perk-choice') {
          if (ctx.pressed('Digit1', 'KeyJ')) pickPerk(0);
          else if (ctx.pressed('Digit2', 'KeyK')) pickPerk(1);
          else if (ctx.pressed('Digit3', 'KeyL')) pickPerk(2);
        } else {
          if (ctx.pressed('KeyA', 'ArrowLeft')) pendingSlip = -1;
          else if (ctx.pressed('KeyD', 'ArrowRight')) pendingSlip = 1;
          if (ctx.pressed('KeyJ', 'Digit1')) pendingJab = true;
          if (ctx.pressed('KeyK', 'Digit2')) pendingStraight = true;
        }
      }

      view.sync(state, frameDt);
      ctx.hud.setStatus(
        mode === 'gauntlet' ? 'Street Boxing · Gauntlet' : 'Street Boxing · 1v1 Bout',
        statusLines(state),
        state.phase === 'fighting' && state.timeLeft <= 8 && !state.over,
      );
      if (!state.over) {
        ctx.hud.setActionButtons(buildActionButtons());
      }
    },

    cameraFocus() {
      const midZ = (state.player.pos + state.opponent.pos) * 0.5;
      return { x: 0, z: midZ };
    },

    cameraRig(aspect) {
      return broadcastShot(state, aspect);
    },

    dispose() {
      hudGuardHeld = false;
      ctx.hud.setActionButtons(null);
      disposeObject(view.scene);
    },
  };
}
