import type { SceneContext } from '../../core/scene-manager';
import type { HudActionButton } from '../../ui/hud';
import { CircleTaps } from './footwork';
import type { Side } from './types';

const directions = [
  { id: 'out', label: 'Out', keys: ['KeyA', 'ArrowLeft'], circle: 0 },
  { id: 'in', label: 'In', keys: ['KeyD', 'ArrowRight'], circle: 0 },
  { id: 'away', label: 'Circle ↑', keys: ['KeyW', 'ArrowUp'], circle: -1 },
  { id: 'near', label: 'Circle ↓', keys: ['KeyS', 'ArrowDown'], circle: 1 },
] as const;

export class MovementControls {
  private readonly touch = new Set<string>();
  private readonly taps = new CircleTaps();
  private slip: Side = 0;

  constructor(private readonly ctx: SceneContext) {}

  reset = (): void => {
    this.touch.clear();
    this.taps.reset();
    this.slip = 0;
  };

  private held(i: number): boolean {
    const d = directions[i];
    return this.touch.has(d.id) || this.ctx.held(...d.keys);
  }

  readPresses(): void {
    for (const d of directions) {
      if (d.circle && this.ctx.pressed(...d.keys)) this.slip = this.taps.press(d.circle, performance.now());
    }
  }

  sample() {
    const slip = this.slip;
    this.slip = 0;
    return { forward: +this.held(1) - +this.held(0), circle: +this.held(3) - +this.held(2), slip };
  }

  buttons(disabled: boolean): HudActionButton[] {
    return directions.map((d, i) => ({
      id: d.id, label: d.label, keyLabel: d.keys[0].slice(3),
      hint: d.circle ? 'Tap twice to slip' : 'Step', accent: '#2ec4b6',
      active: this.held(i), cooldown: 0, disabled,
      onTrigger: () => {
        if (this.touch.has(d.id)) return;
        this.touch.add(d.id);
        if (d.circle) this.slip = this.taps.press(d.circle, performance.now());
      },
      onRelease: () => this.touch.delete(d.id),
    }));
  }
}
