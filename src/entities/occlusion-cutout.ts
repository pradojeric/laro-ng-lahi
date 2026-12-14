import * as THREE from 'three';
import type { Vec2 } from '../core/types';

/** Radius of the see-through circle, in meters (about 2.5 m across). */
const RADIUS = 1.25;
/** Width of the soft, dithered rim at the circle's edge. */
const EDGE = 0.3;
/** Circle grows and shrinks at this many radii per second. */
const OPEN_SPEED = 6;
/** Height of the circle's center on the character: mid-body. */
const CENTER_Y = 0.8;
/** Heights on the character the camera must be able to see: legs and head. */
const PROBE_HEIGHTS = [0.4, 1.3];
/** Number of slices the vision cone's reach is sampled at; the cone has this many + 1 reaches. */
export const CONE_SLICES = 28;

/** A ground-level vision cone whose area should never be hidden behind props. */
export interface ConeCut {
  origin: Vec2;
  /** Heading in radians (three.js rotation.y convention). */
  facing: number;
  halfAngle: number;
  /** CONE_SLICES + 1 reaches, in meters, across the cone from facing - halfAngle to facing + halfAngle. */
  reach: ArrayLike<number>;
}

interface Occluder {
  root: THREE.Object3D;
  /** 0..1: how open this prop's circle is. */
  open: number;
  amount: { value: number };
}

const VERTEX_DECL = 'varying vec3 vCutWorld;\n';
const VERTEX_BODY = 'vCutWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\n';
const FRAGMENT_DECL = `varying vec3 vCutWorld;
uniform vec3 uCutCenter;
uniform vec3 uCutToCamera;
uniform float uCutRadius;
uniform float uCutAmount;
uniform float uConeOn;
uniform vec2 uConeOrigin;
uniform float uConeFacing;
uniform float uConeHalf;
uniform float uConeReach[${CONE_SLICES + 1}];
`;
// Cut away only what lies in front of the character (toward the camera) and inside the circle
// around it as seen on screen. The camera is orthographic, so on-screen distance is the distance
// from the view ray through the character's center.
const FRAGMENT_BODY = `
if (uCutAmount > 0.0) {
  vec3 d = vCutWorld - uCutCenter;
  float along = dot(d, uCutToCamera);
  if (along > 0.0) {
    float r = uCutRadius * uCutAmount;
    float dist = length(d - along * uCutToCamera);
    float inside = 1.0 - smoothstep(r - ${EDGE.toFixed(2)}, r, dist);
    float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (inside > dither) discard;
  }
}
// Vision cone: follow the view ray from this fragment down to the ground. If it lands in the
// visible part of the cone, this fragment hides the cone from the camera: cut it.
if (uConeOn > 0.5 && uCutToCamera.y > 0.01 && vCutWorld.y > 0.05) {
  vec3 g = vCutWorld - uCutToCamera * (vCutWorld.y / uCutToCamera.y);
  vec2 d = g.xz - uConeOrigin;
  float diff = mod(atan(d.x, d.y) - uConeFacing + 3.14159265, 6.2831853) - 3.14159265;
  if (abs(diff) <= uConeHalf) {
    float f = (diff + uConeHalf) / (2.0 * uConeHalf) * ${CONE_SLICES.toFixed(1)};
    int i = min(int(floor(f)), ${CONE_SLICES - 1});
    float reach = mix(uConeReach[i], uConeReach[i + 1], fract(f));
    float inside = 1.0 - smoothstep(reach - ${EDGE.toFixed(2)}, reach, length(d));
    float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (inside > dither) discard;
  }
}
`;

/**
 * Cuts a see-through circle into houses, trees and other props while they stand between
 * the camera and the player, so the player's character never disappears behind them.
 * The rest of the prop stays solid. Optionally also cuts props away over a vision cone
 * (setCone). View-only: it never touches game state.
 */
export class OcclusionCutout {
  private readonly occluders: Occluder[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private readonly origin = new THREE.Vector3();
  private readonly center = { value: new THREE.Vector3() };
  private readonly toCamera = { value: new THREE.Vector3(0, 1, 0) };
  private readonly radius = { value: RADIUS };
  private readonly coneOn = { value: 0 };
  private readonly coneOrigin = { value: new THREE.Vector2() };
  private readonly coneFacing = { value: 0 };
  private readonly coneHalf = { value: 0 };
  private readonly coneReach = { value: new Float32Array(CONE_SLICES + 1) };

  /** player: where the player's character stands, or null when there is none. */
  constructor(private readonly player: () => Vec2 | null) {}

  add(...roots: THREE.Object3D[]): this {
    for (const root of roots) {
      const occluder: Occluder = { root, open: 0, amount: { value: 0 } };
      root.traverse((o) => {
        const mat = (o as THREE.Mesh).material;
        if (!mat || o instanceof THREE.Sprite) return;
        for (const m of Array.isArray(mat) ? mat : [mat]) this.patch(m, occluder);
      });
      this.occluders.push(occluder);
    }
    return this;
  }

  /** Also cut props away over this vision cone; null turns it off. */
  setCone(cone: ConeCut | null): void {
    this.coneOn.value = cone ? 1 : 0;
    if (!cone) return;
    this.coneOrigin.value.set(cone.origin.x, cone.origin.z);
    this.coneFacing.value = cone.facing;
    this.coneHalf.value = cone.halfAngle;
    for (let i = 0; i <= CONE_SLICES; i++) this.coneReach.value[i] = cone.reach[i] ?? 0;
  }

  /** How open a prop's circle is, 0..1; for tests. */
  openness(root: THREE.Object3D): number {
    return this.occluders.find((o) => o.root === root)?.open ?? 0;
  }

  update(camera: THREE.Camera, dt: number): void {
    camera.getWorldDirection(this.toCamera.value).negate();
    const p = this.player();
    if (p) this.center.value.set(p.x, CENTER_Y, p.z);
    const hiding = this.hiding(camera, p);
    const step = OPEN_SPEED * dt;
    for (const o of this.occluders) {
      const goal = hiding.has(o) ? 1 : 0;
      o.open = goal > o.open ? Math.min(goal, o.open + step) : Math.max(goal, o.open - step);
      // Ease in and out so the circle doesn't pop.
      o.amount.value = o.open * o.open * (3 - 2 * o.open);
    }
  }

  private patch(material: THREE.Material, occluder: Occluder): void {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uCutCenter = this.center;
      shader.uniforms.uCutToCamera = this.toCamera;
      shader.uniforms.uCutRadius = this.radius;
      shader.uniforms.uCutAmount = occluder.amount;
      shader.uniforms.uConeOn = this.coneOn;
      shader.uniforms.uConeOrigin = this.coneOrigin;
      shader.uniforms.uConeFacing = this.coneFacing;
      shader.uniforms.uConeHalf = this.coneHalf;
      shader.uniforms.uConeReach = this.coneReach;
      shader.vertexShader = VERTEX_DECL + shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>\n${VERTEX_BODY}`,
      );
      shader.fragmentShader = FRAGMENT_DECL + shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>\n${FRAGMENT_BODY}`,
      );
    };
    material.customProgramCacheKey = () => 'occlusion-cutout';
    material.needsUpdate = true;
  }

  /** The props any probe ray from the player toward the camera passes through. */
  private hiding(camera: THREE.Camera, p: Vec2 | null): Set<Occluder> {
    const hits = new Set<Occluder>();
    if (!p || this.occluders.length === 0) return hits;
    this.raycaster.camera = camera; // needed to hit-test label sprites on props
    const roots = this.occluders.map((o) => o.root);
    for (const y of PROBE_HEIGHTS) {
      this.origin.set(p.x, y, p.z);
      this.raycaster.set(this.origin, this.toCamera.value);
      for (const hit of this.raycaster.intersectObjects(roots, true)) {
        const o = this.ownerOf(hit.object);
        if (o) hits.add(o);
      }
    }
    return hits;
  }

  private ownerOf(obj: THREE.Object3D): Occluder | null {
    for (let at: THREE.Object3D | null = obj; at; at = at.parent) {
      const o = this.occluders.find((x) => x.root === at);
      if (o) return o;
    }
    return null;
  }
}
