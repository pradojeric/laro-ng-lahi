import * as THREE from 'three';
import type { Vec2 } from './types';

const OFFSET = new THREE.Vector3(20, 20, 20);

/** Orthographic camera looking down at 45° from the (+x, +z) corner, smoothly following a target. */
export class IsometricCamera {
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  private viewSize = 20;
  private viewGoal = 20;
  private readonly focus = new THREE.Vector3();
  private readonly goal = new THREE.Vector3();
  private readonly shake = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  /** 0..1; shake strength is trauma squared, so small hits stay subtle. */
  private trauma = 0;

  constructor(private aspect: number) {
    this.applyFrustum();
  }

  resize(aspect: number): void {
    this.aspect = aspect;
    this.applyFrustum();
  }

  setViewSize(size: number): void {
    this.viewSize = size;
    this.viewGoal = size;
    this.applyFrustum();
  }

  /** Smoothly zooms toward a view size (eased in update). */
  zoomTo(size: number): void {
    this.viewGoal = size;
  }

  follow(target: Vec2, snap = false): void {
    this.goal.set(target.x, 0, target.z);
    if (snap) {
      this.focus.copy(this.goal);
      this.update(0);
    }
  }

  addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  update(dt: number): void {
    this.focus.lerp(this.goal, 1 - Math.exp(-dt * 6));
    if (Math.abs(this.viewGoal - this.viewSize) > 1e-3) {
      this.viewSize += (this.viewGoal - this.viewSize) * (1 - Math.exp(-dt * 3));
      this.applyFrustum();
    }
    this.trauma = Math.max(0, this.trauma - dt * 1.8);
    const k = this.trauma * this.trauma * 0.45;
    this.shake.set((Math.random() * 2 - 1) * k, (Math.random() * 2 - 1) * k * 0.5, (Math.random() * 2 - 1) * k);
    this.look.copy(this.focus).add(this.shake);
    this.camera.position.copy(this.look).add(OFFSET);
    this.camera.lookAt(this.look);
    this.camera.updateMatrixWorld();
  }

  private applyFrustum(): void {
    const h = this.viewSize / 2;
    const w = h * this.aspect;
    this.camera.left = -w;
    this.camera.right = w;
    this.camera.top = h;
    this.camera.bottom = -h;
    this.camera.updateProjectionMatrix();
  }
}
