import type { SceneContext } from '../../core/scene-manager.js';
import { HOME, MOUND, basePos, type BaseIndex } from './diamond.js';
import { fieldingTeam, type SipaBallEvent, type SipaBallState } from './sim.js';
import type { DerbyEvent, DerbyState } from './derby.js';
import type { SipaBallView } from './view.js';

export const BASE_LABELS: Record<BaseIndex, string> = {
  0: 'Home',
  1: '1st',
  2: '2nd',
  3: '3rd',
};

function strikeToast(e: Extract<SipaBallEvent, { kind: 'strike' }>): string {
  const count = e.strikes >= 3 ? 'Strike 3 — Strikeout!' : `Strike ${e.strikes}!`;
  if (e.reason === 'called') return `Called ${count}`;
  return e.timing ? `Too ${e.timing} · ${count}` : count;
}

/** Tagalog-flavored HUD toast text for notable 5v5 Match events. */
export function matchToastFor(e: SipaBallEvent): string | null {
  switch (e.kind) {
    case 'kick':
      if (e.tier === 'sweet') return e.byTeam === 'player' ? 'Swak! Solid kick!' : 'Rival nailed a Swak kick!';
      return null;
    case 'strike':
      return strikeToast(e);
    case 'foul':
      return 'Foul!';
    case 'flyCatch':
      return 'Huli! Fly ball caught!';
    case 'pegOut':
      return 'Tama! Pegged out!';
    case 'out':
      if (e.reason === 'force') return `Out at ${BASE_LABELS[e.base ?? 1]}!`;
      if (e.reason === 'tag') return 'Tagged out!';
      return null;
    case 'safe':
      return e.base === 0 ? 'Safe at Home!' : `Safe at ${BASE_LABELS[e.base]}!`;
    case 'run':
      return e.team === 'player'
        ? `Run scored! (You ${e.playerRuns} - ${e.rivalRuns} Rival)`
        : `Rival scores! (You ${e.playerRuns} - ${e.rivalRuns} Rival)`;
    case 'homeRun': {
      const dist = Math.round(e.distance);
      return e.byTeam === 'player'
        ? `Home Run! ${dist}m (+${e.runsScored} ${e.runsScored === 1 ? 'run' : 'runs'})!`
        : `Rival Home Run! (${dist}m)`;
    }
    case 'sideChange':
      return e.half === 'top'
        ? `Palit-Taya! Inning ${e.inning} — Your turn to kick!`
        : `Palit-Taya! Inning ${e.inning} — Defend the diamond!`;
    case 'gameOver':
      return e.won ? 'Panalo!' : 'Talo!';
    default:
      return null;
  }
}

/** Triggers AudioEngine SFX, Fx shake/hitStop, HUD flashes, and 3D view bursts for a 5v5 Match event. */
export function playMatchFeedback(
  ctx: SceneContext,
  view: SipaBallView,
  state: Readonly<SipaBallState>,
  e: SipaBallEvent,
): void {
  switch (e.kind) {
    case 'pitch':
      view.onPitch(`${fieldingTeam(state)}-pitcher`, MOUND, HOME);
      ctx.audio.play('whoosh', 0.45);
      break;
    case 'kick': {
      const isPlayer = e.byTeam === 'player';
      view.onKick(state.batterId, e.tier, e.pos, false);
      ctx.audio.play('thud', isPlayer ? 0.9 : 0.6);
      ctx.audio.play('whoosh', e.tier === 'sweet' ? 0.65 : 0.35);
      if (e.tier === 'sweet') {
        ctx.audio.play('pickup', isPlayer ? 0.9 : 0.5);
        if (isPlayer) {
          ctx.fx.hitStop(0.05);
          ctx.fx.shake(0.24);
          ctx.hud.flash('gold');
        }
      }
      break;
    }
    case 'strike':
      ctx.audio.play(e.strikes >= 3 ? 'tag' : 'tick', 0.75);
      if (e.strikes >= 3) {
        view.onOut(state.batterId, HOME);
        ctx.fx.shake(0.22);
      }
      break;
    case 'foul':
      view.onFoul(e.pos);
      ctx.audio.play('thud', 0.5);
      ctx.audio.play('tick', 0.5);
      break;
    case 'flyCatch':
      view.onFlyCatch(e.fielderId, e.pos);
      ctx.audio.play('pickup', 0.85);
      ctx.audio.play('tag', 0.55);
      ctx.fx.hitStop(0.05);
      ctx.fx.shake(0.18);
      break;
    case 'throw':
      view.onThrow(e.by, state.ball.pos, e.target);
      ctx.audio.play('whoosh', 0.55);
      break;
    case 'pegOut':
      view.onPegOut(e.runnerId, e.pos);
      ctx.audio.play('tag', 0.95);
      ctx.audio.play('thud', 0.7);
      ctx.fx.hitStop(0.065);
      ctx.fx.shake(0.32);
      ctx.hud.flash('danger');
      break;
    case 'out':
      if (e.reason === 'force' || e.reason === 'tag') {
        view.onOut(e.runnerId, e.base !== undefined ? basePos(e.base) : state.ball.pos);
        ctx.audio.play('tag', 0.8);
        ctx.fx.shake(0.2);
      }
      break;
    case 'safe':
      ctx.audio.play('pickup', 0.6);
      break;
    case 'run':
      view.onRunScored(e.team, HOME);
      if (e.team === 'player') {
        ctx.audio.play('point', 1.0);
        ctx.fx.hitStop(0.06);
        ctx.hud.bump();
        ctx.hud.flash('gold');
      } else {
        ctx.audio.play('thud', 0.75);
        ctx.hud.flash('danger');
      }
      break;
    case 'homeRun':
      view.onHomeRun(state.ball.pos, false);
      ctx.audio.play('point', 1.0);
      ctx.audio.play('whistle', 0.65);
      ctx.fx.hitStop(0.09);
      ctx.fx.shake(0.38);
      ctx.hud.bump();
      ctx.hud.flash(e.byTeam === 'player' ? 'gold' : 'danger');
      break;
    case 'sideChange':
      ctx.audio.play('whistle', 0.85);
      break;
    case 'gameOver':
      ctx.audio.play('whistle', 0.9);
      break;
  }

  if (e.kind === 'safe' && state.half === 'top' && e.runnerId !== state.controlledId) return;
  const toast = matchToastFor(e);
  if (toast) ctx.hud.toast(toast);
}

/** Tagalog-flavored HUD toast text for notable Kick Derby events. */
export function derbyToastFor(e: DerbyEvent): string | null {
  switch (e.kind) {
    case 'pitch':
      return e.isGolden ? 'Bolang Ginto! 2x Points!' : null;
    case 'kick':
      return e.tier === 'sweet' ? 'Swak!' : null;
    case 'strike':
      return strikeToast(e);
    case 'foul':
      return 'Foul! (No out)';
    case 'homeRun': {
      const streak = e.multiplier > 1 ? ` ×${e.multiplier} streak` : '';
      const gold = e.isGolden ? ' ×2 Ginto' : '';
      const breakdown = streak || gold ? `${e.basePoints}${streak}${gold} = ` : '';
      return `${e.label} ${e.distance} m · ${breakdown}+${e.points}`;
    }
    case 'out':
      if (e.reason === 'short') {
        const dist = e.distance !== undefined ? ` (${e.distance} m)` : '';
        return `Short of fence${dist} — Out!`;
      }
      return null;
    case 'gameOver':
      return e.won ? 'Magaling! Derby Complete!' : 'Derby Over!';
    default:
      return null;
  }
}

/** Triggers AudioEngine SFX, Fx shake/hitStop, HUD flashes, and 3D view bursts for a Kick Derby event. */
export function playDerbyFeedback(
  ctx: SceneContext,
  view: SipaBallView,
  state: Readonly<DerbyState>,
  e: DerbyEvent,
): void {
  switch (e.kind) {
    case 'pitch':
      view.onPitch('derby-pitcher', state.pitcherPos, HOME);
      ctx.audio.play(e.isGolden ? 'pickup' : 'whoosh', e.isGolden ? 0.85 : 0.45);
      if (e.isGolden) ctx.hud.flash('gold');
      break;
    case 'kick':
      view.onKick('derby-batter', e.tier, e.pos, e.isGolden);
      ctx.audio.play('thud', 0.95);
      ctx.audio.play('whoosh', e.tier === 'sweet' ? 0.7 : 0.4);
      if (e.tier === 'sweet') {
        ctx.audio.play('pickup', 0.9);
        ctx.fx.hitStop(0.055);
        ctx.fx.shake(0.26);
      }
      break;
    case 'strike':
      ctx.audio.play(e.strikes >= 3 ? 'tag' : 'tick', 0.75);
      if (e.strikes >= 3) {
        view.onOut('derby-batter', HOME);
        ctx.fx.shake(0.24);
        ctx.hud.flash('danger');
      }
      break;
    case 'foul':
      view.onFoul(e.pos);
      ctx.audio.play('thud', 0.5);
      ctx.audio.play('tick', 0.45);
      break;
    case 'homeRun':
      view.onHomeRun(state.ball.pos, e.isGolden);
      ctx.audio.play('point', 1.0);
      if (e.tier === 'bubong' || e.isGolden) ctx.audio.play('whistle', 0.6);
      ctx.fx.hitStop(e.tier === 'bubong' ? 0.09 : 0.06);
      ctx.fx.shake(e.tier === 'bubong' ? 0.42 : e.tier === 'kanto' ? 0.3 : 0.22);
      ctx.hud.bump();
      ctx.hud.flash('gold');
      break;
    case 'out':
      if (e.reason === 'short') {
        view.onOut('derby-batter', state.ball.pos);
        ctx.audio.play('tag', 0.7);
        ctx.fx.shake(0.2);
        ctx.hud.flash('danger');
      }
      break;
    case 'gameOver':
      ctx.audio.play('whistle', 0.9);
      break;
  }

  const toast = derbyToastFor(e);
  if (toast) ctx.hud.toast(toast);
}
