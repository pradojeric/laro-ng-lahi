import { BASE_LABELS } from './feedback.js';
import { DIAMOND, distFromHome } from './diamond.js';
import { BUBONG_DISTANCE, KANTO_DISTANCE, derbyMultiplier, type DerbyState } from './derby.js';
import type { SipaBallState, ThrowTarget } from './sim.js';

export function controlledRunner(s: Readonly<SipaBallState>) {
  if (s.phase !== 'live' || s.half !== 'top') return null;
  return s.runners.find((r) => r.active && r.id === s.controlledId) ?? null;
}

export function lockedTarget(s: Readonly<SipaBallState>) {
  if (s.phase !== 'live' || s.half !== 'bottom') return null;
  return s.fielders.some((f) => f.id === s.controlledId && f.hasBall) ? s.throwTarget : null;
}

const POSITIONS = {
  first: 'First baseman', third: 'Third baseman', shortstop: 'Shortstop',
  pitcher: 'Pitcher', outfield: 'Outfielder',
};

function targetLabel(s: Readonly<SipaBallState>, target: ThrowTarget): string {
  switch (target.kind) {
    case 'base': return target.base === undefined ? 'Base' : BASE_LABELS[target.base];
    case 'mound': return 'Mound';
    case 'runner': {
      const runner = s.runners.find((r) => r.id === target.actorId);
      return runner ? `Tama · runner to ${BASE_LABELS[runner.targetBase]}` : 'Tama · runner';
    }
    case 'teammate': {
      const teammate = s.fielders.find((f) => f.id === target.actorId);
      return teammate ? POSITIONS[teammate.role] : 'Teammate';
    }
  }
}

export function matchGoal(s: Readonly<SipaBallState>): string {
  if (s.phase === 'over') return 'Match complete';
  if (s.phase === 'sideChange') return 'Palit-Taya! Switching sides...';
  if (s.phase === 'dead') return s.half === 'top' ? 'Next kicker up...' : 'Back to the mound...';
  if (s.half === 'top') {
    if (s.phase !== 'live') return 'Kick on green for Swak!';
    const runner = controlledRunner(s);
    if (!runner) return 'Play in progress';
    const next = BASE_LABELS[runner.targetBase];
    return runner.onBase ? `Safe at ${BASE_LABELS[runner.currentBase]} · Next ${next}` : `Run to ${next} · Release to stop on base`;
  }
  if (s.phase === 'pitch') return 'Pitch rolling toward home plate...';
  if (s.phase === 'ready') {
    return s.pitchCharging ? `Power ${Math.round(s.pitchCharge * 100)}% · Release to pitch` : 'Aim lane & hold Space/Click to pitch!';
  }
  const target = lockedTarget(s);
  if (target) return `Throw → ${targetLabel(s, target)}`;
  return s.fielders.some((f) => f.hasBall) ? 'Aim at a base or runner' : 'Field the ball · E to switch';
}

export function derbyGoal(s: Readonly<DerbyState>): string {
  if (s.phase === 'over') return 'Derby complete';
  if (s.phase === 'result') return s.outsLeft === 1 ? 'Last out remaining' : 'Next pitch coming up';
  const gold = s.isGoldenPitch ? 'Bolang Ginto ×2 · ' : '';
  if (s.phase === 'flight') {
    const meters = Math.floor(distFromHome(s.ball.pos));
    const next = meters < DIAMOND.fenceRadius ? `Fence ${DIAMOND.fenceRadius} m`
      : meters < KANTO_DISTANCE ? `Kanto ${KANTO_DISTANCE} m`
      : meters < BUBONG_DISTANCE ? `Bubong ${BUBONG_DISTANCE} m` : 'Bubong range';
    return `${gold}${meters} m · ${next}`;
  }
  const number = s.pitchCount + (s.phase === 'ready' ? 1 : 0);
  return `${gold}Pitch ${number} · Next HR ×${derbyMultiplier(s.streak + 1) * (s.isGoldenPitch ? 2 : 1)}`;
}
