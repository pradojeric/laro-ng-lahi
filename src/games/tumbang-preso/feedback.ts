import type { SceneContext } from '../../core/scene-manager';
import { PLAYER_ID, type TumbangEvent, type TumbangState } from './sim';
import type { TumbangView } from './view';

/** Toast text for an event; `asTaya` when the player is the taya. */
export function toastFor(e: TumbangEvent, asTaya: boolean): string | null {
  if (asTaya) {
    switch (e.kind) {
      case 'knocked':
        return 'Tumba! Put the can back up!';
      case 'tagged':
        return 'Taya! +1 tag. The throwers get bolder.';
      case 'canReset':
        return 'The can is up. Now tag them!';
      default:
        return null;
    }
  }
  switch (e.kind) {
    case 'knocked':
      return e.id === PLAYER_ID ? 'Tumba! +2. The taya gets faster!' : 'The can is down. Grab your tsinelas!';
    case 'safe':
      return e.id === PLAYER_ID ? 'Safe! +1' : null;
    case 'tagged':
      return e.id === PLAYER_ID ? null : 'A friend got tagged!';
    case 'canReset':
      return 'The can is back up. Careful!';
    default:
      return null;
  }
}

/** Sound, shake and flashes for one event. Good news for the player is gold; bad news is red. */
export function playFeedback(ctx: SceneContext, view: TumbangView, state: TumbangState, e: TumbangEvent): void {
  const asTaya = state.playerRole === 'taya';
  const mine = 'id' in e && e.id === PLAYER_ID;
  switch (e.kind) {
    case 'thrown':
      ctx.audio.play('whoosh', mine ? 1 : 0.45);
      view.onThrown(e.id, false);
      break;
    case 'sweetThrow':
      if (mine) {
        ctx.audio.play('pickup');
        ctx.hud.toast('Swak! Sweet-spot throw!');
      }
      view.onThrown(e.id, true);
      break;
    case 'rolled':
      if (mine) ctx.audio.play('whoosh', 0.5);
      view.onRolled(e.id, state);
      break;
    case 'knocked':
      ctx.audio.play('clang');
      ctx.fx.shake(mine || asTaya ? 0.4 : 0.15);
      if (mine) {
        ctx.hud.bump();
        ctx.hud.flash('gold');
      } else if (asTaya) {
        ctx.hud.flash('danger');
      }
      view.onKnocked(state);
      break;
    case 'pickedUp':
      if (mine) ctx.audio.play('pickup');
      view.onPickedUp(e.id);
      break;
    case 'safe':
      if (mine) {
        ctx.audio.play('point');
        ctx.hud.bump();
      }
      view.onSafe(e.id);
      break;
    case 'tagged':
      ctx.audio.play('tag', mine || asTaya ? 1 : 0.6);
      ctx.fx.shake(mine || asTaya ? 0.5 : 0.2);
      if (mine) {
        ctx.fx.hitStop(0.2);
        ctx.hud.flash('danger');
      } else if (asTaya) {
        ctx.fx.hitStop(0.12);
        ctx.audio.play('point');
        ctx.hud.bump();
        ctx.hud.flash('gold');
      }
      view.onTagged(e.id);
      break;
    case 'canReset':
      ctx.audio.play('thud');
      view.onCanReset();
      break;
    default:
      break;
  }
}
