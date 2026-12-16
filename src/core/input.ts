import * as THREE from 'three';
import type { InputCommand, Vec2 } from './types';
import { normalize } from './vec2';

// Screen directions mapped onto the ground for a camera sitting at (+x, +y, +z).
const SCREEN_UP: Vec2 = { x: -Math.SQRT1_2, z: -Math.SQRT1_2 };
const SCREEN_RIGHT: Vec2 = { x: Math.SQRT1_2, z: -Math.SQRT1_2 };

const GAME_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyC', 'KeyQ', 'KeyJ', 'KeyK', 'KeyL', 'Space',
  'Digit1', 'Digit2', 'Digit3',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
]);

/** Turns keyboard and mouse state into InputCommands for the local player. */
export class InputDevice {
  private readonly held = new Set<string>();
  private readonly pressed = new Set<string>();
  private pointerHeld = false;
  private hasPointer = false;
  private readonly ndc = new THREE.Vector2();
  private readonly raycaster = new THREE.Raycaster();
  private readonly ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly hit = new THREE.Vector3();

  constructor(target: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (!e.repeat) this.pressed.add(e.code);
      this.held.add(e.code);
      if (GAME_KEYS.has(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.held.delete(e.code));
    window.addEventListener('blur', () => {
      this.held.clear();
      this.pointerHeld = false;
    });
    target.addEventListener('pointerdown', (e) => {
      this.updatePointer(e, target);
      if (e.button === 0) this.pointerHeld = true;
    });
    window.addEventListener('pointerup', (e) => {
      if (e.button === 0) this.pointerHeld = false;
    });
    target.addEventListener('pointermove', (e) => this.updatePointer(e, target));
    target.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** True if any of the keys was pressed since the last endFrame(); consumes the press. */
  consumePressed(...codes: string[]): boolean {
    let any = false;
    for (const c of codes) if (this.pressed.delete(c)) any = true;
    return any;
  }

  /** True if any of the keys is currently held down. */
  isHeld(...codes: string[]): boolean {
    return codes.some((c) => this.held.has(c));
  }

  endFrame(): void {
    this.pressed.clear();
  }

  sample(camera: THREE.Camera): InputCommand {
    const up = this.axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']);
    const right = this.axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']);
    return {
      move: normalize({
        x: SCREEN_UP.x * up + SCREEN_RIGHT.x * right,
        z: SCREEN_UP.z * up + SCREEN_RIGHT.z * right,
      }),
      action: this.held.has('KeyE') || this.held.has('Space') || this.held.has('KeyC'),
      throwHeld: this.pointerHeld,
      aim: this.aimPoint(camera),
      sprint: this.held.has('ShiftLeft') || this.held.has('ShiftRight'),
      dodge: this.held.has('Space'),
    };
  }

  private axis(positive: string[], negative: string[]): number {
    const p = positive.some((k) => this.held.has(k)) ? 1 : 0;
    const n = negative.some((k) => this.held.has(k)) ? 1 : 0;
    return p - n;
  }

  private aimPoint(camera: THREE.Camera): Vec2 | null {
    if (!this.hasPointer) return null;
    this.raycaster.setFromCamera(this.ndc, camera);
    const p = this.raycaster.ray.intersectPlane(this.ground, this.hit);
    return p ? { x: p.x, z: p.z } : null;
  }

  private updatePointer(e: PointerEvent, el: HTMLElement): void {
    const r = el.getBoundingClientRect();
    this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.hasPointer = true;
  }
}
