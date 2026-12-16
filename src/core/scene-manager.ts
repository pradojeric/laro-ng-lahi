import * as THREE from 'three';
import type { GameId, GameResult, InputCommand, Role, Vec2 } from './types';
import type { Hud } from '../ui/hud';
import type { InputDevice } from './input';
import type { IsometricCamera } from './isometric-camera';
import type { CameraShot, RigCamera } from './rig-camera';
import type { BestScores } from './best-scores';
import type { AudioEngine } from './audio';
import type { TuneName } from './tunes';
import type { OcclusionCutout } from '../entities/occlusion-cutout';

/** Screen-level feedback a scene can trigger. */
export interface Fx {
  /** Camera shake; 0..1 trauma added. */
  shake(amount: number): void;
  /** Freezes the simulation briefly so a hit lands. */
  hitStop(seconds: number): void;
}

export interface SceneContext {
  hud: Hud;
  bests: BestScores;
  audio: AudioEngine;
  fx: Fx;
  /** True if any of the keys was pressed this frame; consumes the press. Read it in frameUpdate. */
  pressed(...codes: string[]): boolean;
  /** True if any of the keys is currently held down. */
  held(...codes: string[]): boolean;
  enterGame(id: GameId, role: Role): void;
  finishGame(result: GameResult): void;
}

/** One playable screen: the hub or a game. */
export interface GameScene {
  readonly id: GameId | 'hub';
  readonly scene: THREE.Scene;
  readonly viewSize: number;
  /** Background tune while this scene runs. */
  readonly tune: TuneName;
  /** Cuts a see-through circle into props that hide the player's character. */
  readonly cutout?: OcclusionCutout;
  fixedUpdate(dt: number, input: InputCommand): void;
  frameUpdate(frameDt: number): void;
  cameraFocus(): Vec2;
  /** Optional per-frame view size, for scenes whose camera zooms with the action. */
  cameraViewSize?(): number;
  /**
   * Optional: direct a perspective camera instead of the isometric one. Called every frame with the
   * viewport aspect ratio; when present, cameraFocus and cameraViewSize are ignored.
   */
  cameraRig?(aspect: number): CameraShot;
  onPause?(): void;
  dispose(): void;
}

export type SceneFactory = (ctx: SceneContext, role: Role) => GameScene;

export interface SceneMenuCallbacks {
  onMenuRequest?: () => void;
  onPauseChange?: (open: boolean, active: { id: GameId; role: Role } | null) => void;
  onSceneChange?: (info: { id: GameId | 'hub'; role: Role }) => void;
}

/** Owns the active scene and switches between the hub and games. */
export class SceneManager {
  private readonly ctx: SceneContext;
  private current: GameScene;
  private currentRole: Role = 'standard';
  private pending: { factory: SceneFactory; role: Role } | null = null;
  /** Input device for this frame, so scenes can read one-off key presses. */
  private keys: InputDevice | null = null;
  private paused = false;
  private menuOpen = true;
  private pauseOpen = false;
  private callbacks: SceneMenuCallbacks = {};
  private freeze = 0;
  /** Seconds before keys can close the result card, so a dodge or crouch press doesn't dismiss it. */
  private resultGuard = 0;
  /** Seconds left in the 3-2-1 countdown that opens each game; below 0 shows "Laro!". */
  private countdown = -1;

  constructor(
    private readonly hud: Hud,
    private readonly camera: IsometricCamera,
    private readonly rig: RigCamera,
    private readonly games: Record<GameId, SceneFactory>,
    private readonly hub: SceneFactory,
    bests: BestScores,
    private readonly audio: AudioEngine,
  ) {
    hud.setMuted(audio.muted, () => this.toggleMute());
    this.ctx = {
      hud,
      bests,
      audio,
      fx: {
        shake: (amount) => (this.current.cameraRig ? rig.addTrauma(amount) : camera.addTrauma(amount)),
        hitStop: (seconds) => {
          this.freeze = Math.max(this.freeze, seconds);
        },
      },
      pressed: (...codes) => (this.menuOpen || this.pauseOpen ? false : this.keys?.consumePressed(...codes) ?? false),
      held: (...codes) => (this.menuOpen || this.pauseOpen ? false : this.keys?.isHeld(...codes) ?? false),
      enterGame: (id, role) => {
        this.pending = { factory: this.games[id], role };
      },
      finishGame: (result) => {
        this.setPauseOpen(false);
        this.paused = true;
        this.resultGuard = 0.6;
        const previous = bests.get(result.gameId, result.role);
        const isNewBest = bests.record(result.gameId, result.role, result.score, result.stars);
        audio.setTune(null);
        audio.play(result.won ? 'win' : 'lose');
        if (result.won) hud.flash('gold');
        hud.showResult(
          result,
          { previous, isNewBest },
          () => {
            this.pending = { factory: this.hub, role: 'standard' };
          },
          () => {
            this.pending = { factory: this.games[result.gameId], role: result.role };
          },
        );
      },
    };
    this.current = this.build(hub, 'standard');
  }

  get scene(): THREE.Scene {
    return this.current.scene;
  }

  /** The camera the active scene is seen through. */
  get activeCamera(): THREE.Camera {
    return this.current.cameraRig ? this.rig.camera : this.camera.camera;
  }

  get isInHub(): boolean {
    return this.current.id === 'hub';
  }

  get activeGame(): { id: GameId; role: Role } | null {
    return this.current.id === 'hub' ? null : { id: this.current.id, role: this.currentRole };
  }

  setMenuCallbacks(callbacks: SceneMenuCallbacks): void {
    this.callbacks = callbacks;
  }

  setMenuOpen(open: boolean): void {
    this.menuOpen = open;
    if (open && this.pauseOpen) this.setPauseOpen(false);
  }

  setPauseOpen(open: boolean): void {
    const next = open && !this.isInHub && !this.hud.resultOpen;
    if (next === this.pauseOpen) return;
    this.pauseOpen = next;
    if (next) this.current.onPause?.();
    this.callbacks.onPauseChange?.(this.pauseOpen, this.activeGame);
  }

  togglePause(): void {
    if (this.isInHub || this.hud.resultOpen) return;
    this.setPauseOpen(!this.pauseOpen);
  }

  restartGame(): void {
    if (this.current.id === 'hub') return;
    this.setPauseOpen(false);
    this.pending = { factory: this.games[this.current.id], role: this.currentRole };
  }

  returnToHub(): void {
    this.setPauseOpen(false);
    if (this.current.id === 'hub') return;
    this.pending = { factory: this.hub, role: 'standard' };
  }

  refreshHub(): void {
    if (this.current.id !== 'hub') return;
    this.pending = { factory: this.hub, role: 'standard' };
  }

  fixedUpdate(dt: number, input: InputCommand): void {
    if (this.paused || this.menuOpen || this.pauseOpen || this.countdown > 0) return;
    if (this.freeze > 0) {
      this.freeze -= dt;
      return;
    }
    this.current.fixedUpdate(dt, input);
  }

  frame(frameDt: number, input: InputDevice): void {
    this.keys = input;
    if (input.consumePressed('KeyM')) this.toggleMute();
    if (!this.menuOpen && !this.pauseOpen) this.updateCountdown(frameDt);
    this.resultGuard = Math.max(0, this.resultGuard - frameDt);
    if (this.menuOpen) {
      // Main menu or its sub-modals handle Escape while open.
    } else if (this.hud.resultOpen) {
      if (this.resultGuard === 0) {
        if (input.consumePressed('KeyR')) this.hud.restartResult();
        else if (input.consumePressed('Enter', 'KeyE', 'Space', 'Escape')) this.hud.closeResult();
      }
    } else if (input.consumePressed('Escape')) {
      if (this.current.id !== 'hub') this.togglePause();
      else this.callbacks.onMenuRequest?.();
    }

    if (this.pending) {
      const next = this.pending;
      this.pending = null;
      this.setPauseOpen(false);
      this.current.dispose();
      this.current = this.build(next.factory, next.role);
      this.callbacks.onSceneChange?.({ id: this.current.id, role: this.currentRole });
    }

    // Replays advance on frame time even when fixed updates are stopped.
    if (this.pauseOpen) return;
    this.current.frameUpdate(frameDt);
    if (this.current.cameraRig) {
      const shot = this.current.cameraRig(this.rig.aspect);
      this.rig.frame(shot, shot.cut ?? false);
      this.rig.update(frameDt);
    } else {
      this.camera.follow(this.current.cameraFocus());
      const zoom = this.current.cameraViewSize?.();
      if (zoom !== undefined) this.camera.zoomTo(zoom);
      this.camera.update(frameDt);
    }
    this.current.cutout?.update(this.activeCamera, frameDt);
  }

  private toggleMute(): void {
    this.audio.unlock();
    this.hud.setMuted(this.audio.toggleMute());
  }

  private updateCountdown(frameDt: number): void {
    if (this.countdown <= -0.7) return;
    const before = Math.ceil(this.countdown);
    this.countdown -= frameDt;
    const after = Math.ceil(this.countdown);
    if (after !== before && before > 0) this.audio.play(after > 0 ? 'tick' : 'whistle');
    if (this.countdown > 0) this.hud.setCountdown(String(after));
    else this.hud.setCountdown(this.countdown > -0.7 ? 'Laro!' : null);
  }

  private build(factory: SceneFactory, role: Role): GameScene {
    this.hud.reset();
    this.paused = false;
    this.pauseOpen = false;
    this.freeze = 0;
    this.currentRole = role;
    const s = factory(this.ctx, role);
    this.camera.setViewSize(s.viewSize);
    this.camera.follow(s.cameraFocus(), true);
    if (s.cameraRig) this.rig.frame(s.cameraRig(this.rig.aspect), true);
    this.audio.setTune(s.tune);
    this.countdown = s.id === 'hub' ? -1 : 3;
    if (s.id !== 'hub') {
      this.hud.setCountdown('3');
      this.audio.play('tick');
    }
    return s;
  }
}

/** Frees GPU resources held by every mesh, sprite and texture under root. */
export function disposeObject(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    mesh.geometry?.dispose();
    const mat = mesh.material;
    if (!mat) return;
    for (const m of Array.isArray(mat) ? mat : [mat]) {
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
      m.dispose();
    }
  });
}
