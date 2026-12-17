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
      standard: { label: 'Hider', blurb: 'Hide with two teammates. Two of you must reach base or survive 45 seconds. Only the spotted hider races.' },
      it: { label: 'Seeker', blurb: 'Get two of three hiders out. Tag them or beat the spotted hider to base. Watch for late clues.' },
    },
  },
  'agawan-base': {
    title: 'Agawan Base',
    color: 0xe63946,
    roles: {
      standard: { label: '3v3', blurb: 'Grab the enemy flag and run it back to your base, tag raiders near yours, and rescue captured teammates in 3v3.' },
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
  'sipa-ball': {
    title: 'Sipa Ball',
    color: 0x52b788,
    roles: {
      standard: { label: '5v5 Match', blurb: 'Full 5v5 street kickball. Kick, run bases, catch flies, force out, or peg runners across 3 innings.' },
      it: { label: 'Kick Derby', blurb: 'Blast pitched rubber balls past the barangay fence. Chain home runs for streak multipliers before 10 outs.' },
    },
  },
  'dodge-ball': {
    title: 'Dodge Ball',
    color: 0xff6b35,
    roles: {
      standard: { label: 'Dodger', blurb: 'Start among five dodgers. Catch high balls to revive teammates. Survive 60s, then switch roles. First to two wins!' },
      it: { label: 'Thrower', blurb: 'Start as one of two throwers. Hold to charge, release to hit all five dodgers before time runs out. Switch roles each round. First to two wins!' },
    },
  },
  'street-boxing': {
    title: 'Street Boxing',
    color: 0xd62828,
    roles: {
      standard: { label: '1v1 Bout', blurb: '3-round Boksing sa Kanto. Control range, slip punches, parry for counters, and win by KO or decision.' },
      it: { label: 'Barangay Gauntlet', blurb: 'Face 4 challengers in 2-round fights. Win by knockout or decision. A draw also advances you.' },
    },
  },
};
