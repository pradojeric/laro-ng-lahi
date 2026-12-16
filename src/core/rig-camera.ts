import * as THREE from 'three';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Where a scene-directed perspective camera should be this frame. */
export interface CameraShot {
  position: Vec3;
  /** Point the camera looks at. */
  target: Vec3;
  /** Vertical field of view in degrees. */
  fov: number;
  /** Jump straight to this shot instead of easing (a hard cut, e.g. into a replay). */
  cut?: boolean;
}

/** Perspective camera that eases toward the shot a scene asks for, with the same trauma shake as the isometric camera. */
export class RigCamera {
  readonly camera = new THREE.PerspectiveCamera(40, 1, 0.1, 160);
  private readonly pos = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly goalPos = new THREE.Vector3();
  private readonly goalTarget = new THREE.Vector3();
  private readonly shake = new THREE.Vector3();
  private fovGoal = 40;
  private trauma = 0;

  constructor(aspect: number) {
    this.resize(aspect);
  }

  get aspect(): number {
    return this.camera.aspect;
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  frame(shot: CameraShot, snap = false): void {
    this.goalPos.set(shot.position.x, shot.position.y, shot.position.z);
    this.goalTarget.set(shot.target.x, shot.target.y, shot.target.z);
    this.fovGoal = shot.fov;
    if (snap) {
      this.pos.copy(this.goalPos);
      this.target.copy(this.goalTarget);
      this.camera.fov = shot.fov;
      this.camera.updateProjectionMatrix();
      this.update(0);
    }
  }

  addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  update(dt: number): void {
    const k = 1 - Math.exp(-dt * 5);
    this.pos.lerp(this.goalPos, k);
    this.target.lerp(this.goalTarget, k);
    if (Math.abs(this.camera.fov - this.fovGoal) > 1e-3) {
      this.camera.fov += (this.fovGoal - this.camera.fov) * k;
      this.camera.updateProjectionMatrix();
    }
    this.trauma = Math.max(0, this.trauma - dt * 1.8);
    const s = this.trauma * this.trauma * 0.12;
    this.shake.set((Math.random() * 2 - 1) * s, (Math.random() * 2 - 1) * s, (Math.random() * 2 - 1) * s);
    this.camera.position.copy(this.pos).add(this.shake);
    this.camera.lookAt(this.target.x + this.shake.x * 0.5, this.target.y + this.shake.y * 0.5, this.target.z + this.shake.z * 0.5);
    this.camera.updateMatrixWorld();
  }
}
