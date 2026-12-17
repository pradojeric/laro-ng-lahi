import type { SceneContext } from '../../core/scene-manager';
import {

  SOUTH_THROWER_ID,
  type DodgeBallEvent,
  type DodgeBallState,
  type ThrowKind,
} from './types';
import type { DodgeBallView } from './view';

const THROW_LABELS: Record<ThrowKind, string> = {
  high: 'High Throw',
  low: 'Low Skimmer',
  fast: 'Fastball',
};

export function playDodgeBallFeedback(
  ctx: SceneContext,
  view: DodgeBallView,
  state: DodgeBallState,
  e: DodgeBallEvent,
  controlledId?: string,
): void {
  const isDodgerRole = state.playerRole === 'dodger';

  switch (e.kind) {
    case 'evade': {
      const d = state.dodgers.find((x) => x.id === e.dodgerId);
      view.onEvade(e.dodgerId, e.move, e.pos, d?.dashDir ?? { x: 1, z: 0 });
      if (e.dodgerId === controlledId) {
        ctx.audio.play('whoosh', 0.65);
      }
      break;
    }
    case 'windup': {
      if (isDodgerRole) {
        ctx.audio.play('tick', 0.45);
      }
      break;
    }
    case 'throw': {
      view.onThrow(e.throwerId, e.throwKind, e.pos);
      const mine = e.throwerId === SOUTH_THROWER_ID && !isDodgerRole;
      ctx.audio.play('whoosh', mine || e.throwKind === 'fast' ? 0.95 : 0.6);
      break;
    }
    case 'dodged': {
      view.onDodged(e.pos, e.throwKind);
      if (e.dodgerId === controlledId) {
        ctx.audio.play('point', 0.85);
        ctx.hud.bump();
        ctx.hud.flash('gold');
        const label = e.move === 'duck' ? 'Nice Duck!' : e.move === 'jump' ? 'Clean Jump!' : 'Slick Dash!';
        ctx.hud.toast(`${label} Dodged ${THROW_LABELS[e.throwKind]}!`);
      }
      break;
    }
    case 'hit': {
      view.onHit(e.dodgerId, e.pos);
      const playerHit = e.dodgerId === controlledId;
      const playerScored = !isDodgerRole;
      ctx.audio.play('tag', playerHit || playerScored ? 1 : 0.55);
      ctx.fx.shake(playerHit ? 0.55 : playerScored ? 0.38 : 0.15);
      if (playerHit) {
        ctx.fx.hitStop(0.14);
        ctx.hud.flash('danger');
        ctx.hud.toast(e.remainingLives > 0 ? `Tama! ${e.remainingLives} ${e.remainingLives === 1 ? 'life' : 'lives'} left!` : 'Out! Follow the gold ring');
      } else if (playerScored) {
        ctx.fx.hitStop(0.08);
        ctx.audio.play('point', 0.8);
        ctx.hud.bump();
        ctx.hud.flash('gold');
        ctx.hud.toast(e.remainingLives > 0 ? `Tama! (${e.remainingLives} left)` : 'Tama! Dodger eliminated!');
      }
      break;
    }
    case 'eliminated': {
      view.onEliminated(e.dodgerId, e.pos);
      break;
    }
    case 'save':
      ctx.audio.play('pickup', 0.85);
      ctx.hud.toast(e.revived ? 'Salò! Teammate back in!' : 'Salò! High ball caught!');
      view.onDodged(e.pos, 'high');
      break;
    case 'caught': {
      if (!isDodgerRole && e.throwerId === SOUTH_THROWER_ID) {
        ctx.audio.play('pickup', 0.65);
      }
      break;
    }
  }
}
