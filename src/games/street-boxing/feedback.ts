import type { SceneContext } from '../../core/scene-manager';
import { PERKS } from './roster';
import type { BoxingEvent, PunchKind, StreetBoxingState } from './types';
import type { StreetBoxingView } from './view';

const PUNCH_NAME: Record<PunchKind, string> = { jab: 'JAB', straight: 'STRAIGHT', hook: 'HOOK', uppercut: 'UPPERCUT' };

function isHeavy(punch: PunchKind): boolean {
  return punch !== 'jab';
}

export function playStreetBoxingFeedback(
  ctx: SceneContext,
  view: StreetBoxingView,
  _state: StreetBoxingState,
  e: BoxingEvent,
): void {
  switch (e.kind) {
    case 'punch': {
      ctx.audio.play('whoosh', isHeavy(e.punch) ? 0.85 : 0.55);
      break;
    }
    case 'slip': {
      if (e.fighter === 'player') {
        ctx.audio.play('whoosh', 0.45);
      }
      break;
    }
    case 'slip-evade': {
      view.onSlipEvade(e.defender);
      if (e.defender === 'player') {
        ctx.audio.play('point', 0.7);
        ctx.hud.toast('Slick Slip! Counter ready!');
      }
      break;
    }
    case 'parry': {
      view.onParry(e.defender);
      ctx.audio.play('point', 1.0);
      ctx.audio.play('pickup', 0.8);
      ctx.fx.hitStop(0.09);
      ctx.fx.shake(0.32);
      if (e.defender === 'player') {
        ctx.hud.bump();
        ctx.hud.flash('gold');
        ctx.hud.toast('PARRY! Opponent staggered!');
      } else {
        ctx.hud.toast('Parried!');
      }
      break;
    }
    case 'block': {
      view.onBlock(e.defender, e.guardBreak);
      ctx.audio.play('thud', e.guardBreak ? 1.0 : 0.65);
      ctx.fx.shake(e.guardBreak ? 0.42 : 0.14);
      if (e.guardBreak) {
        ctx.fx.hitStop(0.08);
        if (e.attacker === 'player') {
          ctx.audio.play('point', 0.85);
          ctx.hud.bump();
          ctx.hud.flash('gold');
          ctx.hud.toast('GUARD BREAK! Punish now!');
        } else {
          ctx.hud.flash('danger');
          ctx.hud.toast('Guard Broken!');
        }
      }
      break;
    }
    case 'hit': {
      const heavy = isHeavy(e.punch) || e.counter !== 'none' || e.combo >= 3;
      view.onHit(e.defender, heavy, e.counter);
      ctx.audio.play(heavy ? 'tag' : 'thud', heavy ? 0.95 : 0.72);
      ctx.fx.shake(heavy ? 0.42 : 0.2);
      if (heavy) ctx.fx.hitStop(0.06);

      if (e.attacker === 'player') {
        ctx.hud.bump();
        if (e.counter === 'parry') {
          ctx.hud.flash('gold');
          ctx.hud.toast(`PARRY COUNTER! -${e.damage} HP`);
        } else if (e.counter === 'slip') {
          ctx.hud.flash('gold');
          ctx.hud.toast(`SLIP COUNTER! -${e.damage} HP`);
        } else if (e.interrupt) {
          ctx.hud.toast('Interrupted!');
        } else if (e.combo >= 2) {
          ctx.hud.toast(`${e.combo}-HIT COMBO! ${PUNCH_NAME[e.punch]}`);
        } else if (e.punch === 'uppercut' || e.punch === 'hook') {
          ctx.hud.toast(`${PUNCH_NAME[e.punch]}! -${e.damage} HP`);
        }
      } else {
        ctx.hud.flash('danger');
        if (e.slippedInto) ctx.hud.toast('Slipped INTO the hook! Slip away from it.');
        else if (e.onRopes) ctx.hud.toast('On the ropes! Step forward to escape!');
      }
      break;
    }
    case 'knockdown': {
      view.onKnockdown(e.defender);
      ctx.audio.play('tag', 1.0);
      ctx.audio.play(e.defender === 'opponent' ? 'win' : 'lose', 0.85);
      ctx.fx.hitStop(0.16);
      ctx.fx.shake(0.68);
      if (e.defender === 'opponent') {
        ctx.hud.bump();
        ctx.hud.flash('gold');
        ctx.hud.toast(e.ko ? 'KNOCKOUT!!' : 'KNOCKDOWN!');
      } else {
        ctx.hud.flash('danger');
        ctx.hud.toast(e.ko ? 'KNOCKED OUT!' : 'You are down! MASH J / K / Space to get up!');
      }
      break;
    }
    case 'parry-whiff': {
      if (e.fighter === 'player') ctx.hud.toast('Parry whiffed — guard open!');
      break;
    }
    case 'dazed': {
      view.onDazed(e.fighter);
      ctx.audio.play('clang', 0.8);
      ctx.hud.toast(e.fighter === 'player' ? 'DAZED! Back off!' : 'Opponent DAZED! Go for the Uppercut!');
      if (e.fighter === 'player') ctx.hud.flash('danger');
      break;
    }
    case 'count': {
      ctx.audio.play('tick', e.count >= 8 ? 0.9 : 0.6);
      break;
    }
    case 'getup': {
      ctx.audio.play('go', 0.7);
      ctx.hud.toast(e.fighter === 'player' ? `Back on your feet! (${e.hp} HP)` : 'They beat the count!');
      break;
    }
    case 'perk-offer': {
      ctx.audio.play('pickup', 0.8);
      ctx.hud.toast('Choose a perk for the next bout! (1 / 2 / 3)');
      break;
    }
    case 'perk-chosen': {
      ctx.audio.play('point', 0.9);
      ctx.hud.flash('gold');
      ctx.hud.toast(`Perk: ${PERKS[e.perk].label}`);
      break;
    }
    case 'round-end': {
      ctx.audio.play('go', 0.85);
      ctx.hud.toast(`End of Round ${e.round}! Get ready for Round ${e.nextRound}!`);
      break;
    }
    case 'challenger-defeated': {
      ctx.audio.play('point', 1.0);
      ctx.hud.flash('gold');
      ctx.hud.toast(`KO! Next challenger: ${e.nextName}`);
      break;
    }
    case 'bell': {
      ctx.audio.play('go', 0.95);
      ctx.hud.toast('DING DING! Fight!');
      break;
    }
  }
}
