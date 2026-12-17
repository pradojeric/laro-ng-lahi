import { angleOf, sub } from '../../core/vec2';
import { starLine } from '../../ui/stars';
import { BASE } from './map';
import { simulating } from './match';
import { score, taguanStars, TUNING, type TaguanOutcome, type TaguanState } from './sim';

export const outcomeText: Record<TaguanOutcome, string> = {
  saved: 'Safe at base', outran: 'Hider won the race', survived: 'Survived', caught: 'Tagged', pung: 'Pung! Seeker won the race',
};

// The isometric camera looks from +x,+z, so world +z points down-left.
export function arrow(angle: number): string {
  return ['↙', '↓', '↘', '→', '↗', '↑', '↖', '←'][(Math.round(angle / (Math.PI / 4)) + 8) % 8];
}

function personalText(result: TaguanOutcome) {
  if (result === 'outran') return 'You won the race';
  if (result === 'pung') return 'Pung! You lost the race';
  return 'You · ' + outcomeText[result];
}

export function summary(s: TaguanState): string[] {
  const { safe, out, personal } = s.lastRound!;
  const detail = s.playerRole === 'seeker' ? outcomeText[s.outcome!] : personal ? personalText(personal) : 'Still hiding';
  return [detail, safe + ' safe · ' + out + ' out'];
}

export function feedback(s: TaguanState) {
  const { safe, out } = score(s);
  const seeker = s.playerRole === 'seeker';
  const me = s.hiders[0];
  const lines = [
    `Wins ${s.rounds} ${starLine(taguanStars(s))} · Level ${s.level + 1}`,
    `${safe} safe · ${out} out · ${s.hiders.length - safe - out} left`,
  ];
  let banner: string | null = null;
  if (simulating(s)) {
    banner = 'Finishing round…';
    lines.push(personalText(me.outcome!));
  } else if (s.runner) {
    const name = 'H' + (s.hiders.indexOf(s.runner) + 1);
    const watching = !seeker && s.runner !== me;
    banner = watching ? `${name} is racing · You’re frozen` : seeker ? `Nakita kita! Race ${name}!` : 'Spotted! Run home!';
    if (!seeker && !watching && !me.leftBase) {
      banner = 'Spotted!';
      lines.push('Go beyond 6 m before returning');
      return { banner, lines };
    }
    const pos = seeker ? s.seeker.pos : s.runner.pos;
    lines.push(`${arrow(angleOf(sub(BASE, pos)))} Base · ${watching ? 'Wait for the race' : seeker ? 'Tag or beat them home' : 'Beat the seeker'}`);
  } else {
    if (s.phase === 'counting') {
      banner = `Round ${s.rounds + 1} · ${seeker ? 'Eyes closed' : 'Hide!'} ${Math.ceil(s.countLeft)}`;
    } else {
      lines.push(`${Math.ceil(s.seekLeft)}s · ${seeker ? 'Get two out' : 'Two must save or survive'}`);
      if (seeker && s.clue) banner = `Clue  ${arrow(s.clue.angle)}  Check this direction`;
    }
    if (!seeker) {
      const away = Math.hypot(me.pos.x, me.pos.z) > TUNING.leaveDistance;
      lines.push(s.phase === 'counting' && away ? 'Stay out until the count ends'
        : me.leftBase ? 'Return to base or stay hidden' : 'Go beyond 6 m to unlock base');
      if (me.hidden) lines.push('In cover · Hard to see');
      else if (me.crouching) lines.push('Find crates or a hedge');
      else if (me.sprinting && s.phase === 'seeking') lines.push('Loud sprint!');
    }
  }
  return { banner, lines };
}
