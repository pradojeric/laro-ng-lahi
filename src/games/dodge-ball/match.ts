import { createDodgeBallState, dodgeBallScore, type DodgeBallRole, type ActionSlot } from './sim';

export class Match {
  wins = 0;
  losses = 0;
  total = 0;
  state;

  constructor(role: DodgeBallRole) {
    this.state = createDodgeBallState(role);
  }

  get finished() { return this.wins === 2 || this.losses === 2; }
  get score() { return Math.round(this.total / Math.max(1, this.wins + this.losses)); }
  get stars() { return this.wins !== 2 ? 0 : this.losses ? 2 : 3; }

  advance() {
    if (!this.state.over || this.finished) return;
    this.total += dodgeBallScore(this.state);
    if (this.state.won) this.wins++;
    else this.losses++;
    if (!this.finished) {
      this.state = createDodgeBallState(this.state.playerRole === 'thrower' ? 'dodger' : 'thrower');
    }
  }
}

export class Charge {
  slot: ActionSlot | null = null;
  power = 0;

  start(slot: ActionSlot) {
    if (!this.slot) this.slot = slot;
  }

  tick(dt: number) {
    if (this.slot) this.power = Math.min(1, this.power + dt / 0.75);
  }

  release(slot: ActionSlot) {
    if (slot !== this.slot) return;
    const shot = { trigger: slot, charge: this.power };
    this.cancel();
    return shot;
  }

  cancel() {
    this.slot = null;
    this.power = 0;
  }
}
