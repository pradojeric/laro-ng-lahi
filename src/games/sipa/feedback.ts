import type { SceneContext } from '../../core/scene-manager';
import { AI_ID, PLAYER_ID, streakMultiplier, type SipaEvent, type SipaMode, type SipaState } from './sim';
import type { SipaView } from './view';

/** Toast text for notable sipa events. */
export function toastFor(e: SipaEvent, mode: SipaMode): string | null {
  switch (e.kind) {
    case 'kick': {
      if (e.by !== PLAYER_ID) return null;
      if (mode === 'freestyle') {
        if (e.tier === 'sweet' && e.streak > 0 && e.streak % 5 === 0) {
          return `Swak! ${e.streak} streak (x${streakMultiplier(e.streak)})!`;
        }
        if (e.tier === 'sweet') return `Swak! +${e.points}`;
        if (e.streak > 0 && e.streak % 10 === 0) return `${e.streak} in a row!`;
        return null;
      }
      if (e.duelAction === 'set') {
        return e.tier === 'sweet' ? '1/2 Swak Set! Now pass it!' : '1/2 Set! Kick again to pass!';
      }
      return e.tier === 'sweet' ? '2/2 Swak! Sharp pass!' : '2/2 Passed! Rival\'s turn!';
    }
    case 'drop':
      if (mode === 'freestyle') return 'Bagsak! Sipa dropped!';
      return null;
    case 'point':
      return e.winner === 'player'
        ? `Panalo sa rally! (${e.playerPoints} - ${e.aiPoints})`
        : `Point to rival (${e.playerPoints} - ${e.aiPoints})`;
    case 'gust':
      return 'Hangin! Watch the wind drift!';
    default:
      return null;
  }
}

/** Sound, shake, hitStop, HUD flashes, and view bursts for one event. */
export function playFeedback(ctx: SceneContext, view: SipaView, state: SipaState, e: SipaEvent): void {
  const mine = 'by' in e && e.by === PLAYER_ID;
  switch (e.kind) {
    case 'serve':
      ctx.audio.play('whoosh', 0.45);
      break;
    case 'kick':
      view.onKick(e.by, e.tier, e.pos, state.sipa.y);
      if (e.tier === 'sweet') {
        ctx.audio.play('pickup', mine ? 1.0 : 0.6);
        if (mine) {
          ctx.audio.play('point', 0.55);
          ctx.fx.hitStop(0.045);
          ctx.fx.shake(0.18);
          ctx.hud.bump();
          ctx.hud.flash('gold');
        }
      } else {
        ctx.audio.play('thud', mine ? 0.55 : 0.35);
        ctx.audio.play('whoosh', mine ? 0.4 : 0.25);
        if (mine && state.mode === 'freestyle') ctx.hud.bump();
      }
      break;
    case 'whiff':
      view.onWhiff(e.by);
      if (mine) ctx.audio.play('whoosh', 0.35);
      break;
    case 'drop':
      view.onDrop(e.side === 'player' ? PLAYER_ID : AI_ID, e.pos);
      ctx.audio.play('thud', e.side === 'player' ? 0.95 : 0.65);
      if (e.side === 'player') {
        ctx.fx.shake(0.32);
        ctx.hud.flash('danger');
      }
      break;
    case 'point':
      view.onPoint(e.winner === 'player' ? PLAYER_ID : AI_ID, e.winner === 'player' ? 0xffd23f : 0xe05252);
      if (e.winner === 'player') {
        ctx.audio.play('point', 1.0);
        ctx.fx.hitStop(0.08);
        ctx.hud.bump();
        ctx.hud.flash('gold');
      } else {
        ctx.audio.play('tag', 0.7);
      }
      break;
    default:
      break;
  }
}
