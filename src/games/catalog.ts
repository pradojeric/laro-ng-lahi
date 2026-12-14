import type { GameId, Role } from '../core/types';

export interface RoleInfo {
  /** Short name shown on the role buttons, e.g. "Runner". */
  label: string;
  blurb: string;
}

export interface GameInfo {
  title: string;
  color: number;
  /** Every game has the usual role and the "it"; a rumble mode is optional. */
  roles: Record<Exclude<Role, 'rumble'>, RoleInfo> & { rumble?: RoleInfo };
}

export const GAME_CATALOG: Record<GameId, GameInfo> = {
  patintero: {
    title: 'Patintero',
    color: 0x3d8bff,
    roles: {
      standard: { label: 'Runner', blurb: 'Slip past the guards on the lines, reach the far end, and run back home.' },
      it: { label: 'Guard', blurb: 'Guard the lines and tag the runner as many times as you can.' },
    },
  },
  'tumbang-preso': {
    title: 'Tumbang Preso',
    color: 0xff9f1c,
    roles: {
      standard: { label: 'Thrower', blurb: 'Knock the can down with your tsinelas, then grab it back before the taya tags you.' },
      it: { label: 'Taya', blurb: 'Guard the can and tag throwers who step past the line while it stands.' },
    },
  },
  taguan: {
    title: 'Taguan',
    color: 0x9b5de5,
    roles: {
      standard: { label: 'Hider', blurb: 'Hide while the seeker counts, then race back to base without being caught.' },
      it: { label: 'Seeker', blurb: 'Count, then find the hider and beat them back to base.' },
    },
  },
  'agawan-base': {
    title: 'Agawan Base',
    color: 0xe63946,
    roles: {
      standard: { label: '3v3', blurb: 'Raid the enemy base, tag raiders near yours, and rescue captured teammates in 3v3.' },
      it: { label: '5v5', blurb: 'Same rules on a wider street with five per side. More raiders, more rescues, more chaos.' },
    },
  },
  sipa: {
    title: 'Sipa',
    color: 0x2ec4b6,
    roles: {
      standard: { label: 'Freestyle', blurb: 'Keep the sipa airborne with timed kicks and build a streak as the wind picks up.' },
      it: { label: '1v1 Duel', blurb: 'Pass the sipa up and down the kalye. Drop it on your turn and your rival scores.' },
      rumble: { label: 'Royal Rumble', blurb: 'Six players on the barangay court. Drop it on your turn and you\'re out. Last one standing wins.' },
    },
  },
};
