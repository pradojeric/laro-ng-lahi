import type { SceneContext } from '../../../core/scene-manager';
import type { SipaView } from '../view';
import { actorById, PLAYER_ID, type RumbleEvent, type RumbleState } from './sim';

function nameOf(s: Readonly<RumbleState>, id: string | null): string {
  return (id && actorById(s, id)?.name) ?? '?';
}

/** Toast text for notable Royal Rumble events. */
export function rumbleToastFor(e: RumbleEvent, s: Readonly<RumbleState>): string | null {
  switch (e.kind) {
    case 'kick':
      if (e.by === PLAYER_ID) {
        if (e.action === 'set') return e.tier === 'sweet' ? '1/2 Swak Set! Now aim and pass!' : '1/2 Set! Aim at someone and kick!';
        return `Pasa kay ${nameOf(s, e.target)}!`;
      }
      return e.action === 'pass' && e.target === PLAYER_ID ? `Sa'yo! ${nameOf(s, e.by)} passed to you!` : null;
    case 'out':
      return e.id === PLAYER_ID ? null : `${nameOf(s, e.id)} is out! ${e.remaining} left`;
    case 'windUp':
      return 'Lumalakas ang hangin! The wind picks up!';
    default:
      return null;
  }
}

/** Sound, shake, HUD flashes and view bursts for one Royal Rumble event. */
export function playRumbleFeedback(ctx: SceneContext, view: SipaView, s: Readonly<RumbleState>, e: RumbleEvent): void {
  const mine = 'by' in e && e.by === PLAYER_ID;
  switch (e.kind) {
    case 'serve':
      ctx.audio.play('whoosh', 0.45);
      break;
    case 'kick':
      view.onKick(e.by, e.tier, e.pos, s.sipa.y);
      if (e.tier === 'sweet') {
        ctx.audio.play('pickup', mine ? 1.0 : 0.5);
        if (mine) {
          ctx.audio.play('point', 0.5);
          ctx.fx.hitStop(0.045);
          ctx.fx.shake(0.16);
          ctx.hud.flash('gold');
        }
      } else {
        ctx.audio.play('thud', mine ? 0.55 : 0.3);
        ctx.audio.play('whoosh', mine ? 0.4 : 0.2);
      }
      if (e.action === 'pass' && e.target === PLAYER_ID) ctx.audio.play('tick', 0.7);
      break;
    case 'whiff':
      view.onWhiff(e.by);
      if (mine) ctx.audio.play('whoosh', 0.35);
      break;
    case 'drop':
      view.onDrop(e.by, e.pos);
      ctx.audio.play('thud', mine ? 0.95 : 0.65);
      if (mine) {
        ctx.fx.shake(0.32);
        ctx.hud.flash('danger');
      }
      break;
    case 'out':
      if (e.id !== PLAYER_ID) {
        ctx.audio.play('tag', 0.7);
        ctx.hud.bump();
      }
      break;
    case 'windUp':
      ctx.audio.play('whistle', 0.5);
      break;
    case 'gameOver':
      if (e.won) {
        view.onPoint(PLAYER_ID, 0xffd23f);
        ctx.audio.play('point', 1.0);
      }
      break;
    default:
      break;
  }
}
