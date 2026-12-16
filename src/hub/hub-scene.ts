import * as THREE from 'three';
import type { GameId, Role, Vec2 } from '../core/types';
import type { GameScene, SceneContext } from '../core/scene-manager';
import { disposeObject } from '../core/scene-manager';
import { createStage } from '../core/stage';
import { clamp, distance } from '../core/vec2';
import { createStamina, stepStamina } from '../core/stamina';
import { resolveCircle } from '../entities/collision';
import { CharacterRig } from '../entities/character';
import { createLabelSprite } from '../entities/label-sprite';
import { updateBanderitas } from '../entities/ambient';
import { flatMaterial } from '../entities/props';
import { GAME_CATALOG } from '../games/catalog';
import type { BestScores } from '../core/best-scores';
import { starLine } from '../ui/stars';
import { Footsteps } from '../core/audio';
import { DustTrail, Particles } from '../entities/particles';
import { OcclusionCutout } from '../entities/occlusion-cutout';
import { HUB_BOUNDS, HUB_COLLIDERS, HUB_PADS, HUB_SPAWN, zoneAt } from './hub-layout';
import { buildHubScenery } from './hub-scenery';
import { HubNpcs } from './hub-npcs';
import { HubMinimap } from './hub-minimap';

const WALK_SPEED = 5.2;
const SPRINT_SPEED = 8.4;
const PLAYER_RADIUS = 0.35;
const PAD_RADIUS = 1.5;
const HUB_VIEW_SIZE = 18;

/** Builds the glowing game portal pads and their title/star labels. */
function buildPads(scene: THREE.Scene, bests: BestScores): THREE.Mesh[] {
  return HUB_PADS.map(({ id, pos }) => {
    const info = GAME_CATALOG[id];
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(1.3, 1.3, 0.1, 32),
      flatMaterial(info.color, { emissive: info.color, emissiveIntensity: 0.42 }),
    );
    pad.position.set(pos.x, 0.05, pos.z);
    pad.receiveShadow = true;
    const label = createLabelSprite(padLabel(id, bests), { height: 0.8 });
    label.position.set(pos.x, 2.6, pos.z);
    scene.add(pad, label);
    const roles = roleStars(id, bests);
    if (roles) {
      // Stars per role go on a smaller second line, so the title label stays short.
      const sub = createLabelSprite(roles, { height: 0.5 });
      sub.position.set(pos.x, 1.95, pos.z);
      scene.add(sub);
    }
    return pad;
  });
}

/** Title, plus the usual role's stars as before roles existed, when only that role has been played. */
function padLabel(id: GameId, bests: BestScores): string {
  const { title } = GAME_CATALOG[id];
  const best = bests.get(id, 'standard');
  return best && !bests.get(id, 'it') && !bests.get(id, 'rumble') ? `${title} ${starLine(best.stars)}` : title;
}

/** Modes a game offers, in button order: usual role, "it", then rumble if the game has one. */
function rolesOf(id: GameId): Role[] {
  return GAME_CATALOG[id].roles.rumble ? ['standard', 'it', 'rumble'] : ['standard', 'it'];
}

function roleLabel(id: GameId, role: Role): string {
  const { roles } = GAME_CATALOG[id];
  return role === 'rumble' ? roles.rumble?.label ?? '' : roles[role].label;
}

/** "Runner ★☆☆ · Guard ★★☆" once a mode other than the usual one has been played; null otherwise. */
function roleStars(id: GameId, bests: BestScores): string | null {
  if (!bests.get(id, 'it') && !bests.get(id, 'rumble')) return null;
  return rolesOf(id)
    .map((role) => `${roleLabel(id, role)} ${starLine(bests.get(id, role)?.stars ?? 0)}`)
    .join(' · ');
}

const HUB_HELP = 'WASD / arrows: walk · Shift: sprint · 1 / E: play · N: map · M: mute';

/** Help line naming the keys for this pad's own modes, e.g. "1 / E: 3v3 · 2: 5v5". */
function padHelp(id: GameId): string {
  const keys = rolesOf(id).map((role, i) => `${i === 0 ? '1 / E' : i + 1}: ${roleLabel(id, role)}`);
  return `WASD / arrows: walk · Shift: sprint · ${keys.join(' · ')} · M: mute`;
}

function roleButton(id: GameId, role: Role, bests: BestScores): string {
  const best = bests.get(id, role);
  return `${rolesOf(id).indexOf(role) + 1}: ${roleLabel(id, role)}${best ? ` (best ${best.score})` : ''}`;
}

export function createHub(ctx: SceneContext): GameScene {
  const scene = createStage({
    size: HUB_BOUNDS,
    groundColor: 0x8cc06a,
    mood: 'golden-hour',
    groundTexture: 'grass',
    groundRepeat: 26,
    fog: true,
  });
  const { props, banderitas, motes } = buildHubScenery(scene, HUB_PADS.map((p) => p.pos));
  const pads = buildPads(scene, ctx.bests);
  const npcs = new HubNpcs(scene);
  const minimap = new HubMinimap();

  const player = new CharacterRig({ shirt: 0x2f6fde, accessory: 'cap', hairStyle: 'spiky' });
  const particles = new Particles();
  const dust = new DustTrail(particles);
  const steps = new Footsteps(ctx.audio, 0.95, 0.7);
  const stamina = createStamina();
  scene.add(player.group, particles.object);

  let pos: Vec2 = { ...HUB_SPAWN };
  let heading = 0;
  let sprinting = false;
  const cutout = new OcclusionCutout(() => pos).add(...props);
  // Start "held" so an E press that closed a result card can't immediately re-enter a game.
  let prevAction = true;
  let time = 0;

  ctx.hud.setHelp(HUB_HELP);
  let helpPad: GameId | null = null;

  const nearestPad = () => HUB_PADS.find((p) => distance(p.pos, pos) < PAD_RADIUS) ?? null;
  let entering = false;
  const enter = (id: GameId, role: Role): void => {
    if (entering) return;
    entering = true;
    ctx.audio.play('pickup');
    ctx.enterGame(id, role);
  };

  return {
    id: 'hub',
    scene,
    cutout,
    viewSize: HUB_VIEW_SIZE,
    tune: 'hub',
    fixedUpdate(dt, input) {
      const moving = Math.hypot(input.move.x, input.move.z) > 0.05;
      sprinting = stepStamina(stamina, input.sprint, moving, dt);
      const speed = sprinting ? SPRINT_SPEED : WALK_SPEED;

      if (moving) {
        heading = Math.atan2(input.move.x, input.move.z);
      }

      const next = { x: pos.x + input.move.x * speed * dt, z: pos.z + input.move.z * speed * dt };
      const separated = npcs.separatePlayer(next, PLAYER_RADIUS);
      const solved = resolveCircle(separated, PLAYER_RADIUS, HUB_COLLIDERS);
      pos = { x: clamp(solved.x, -HUB_BOUNDS, HUB_BOUNDS), z: clamp(solved.z, -HUB_BOUNDS, HUB_BOUNDS) };

      npcs.update(dt, pos);

      const pad = nearestPad();
      if (pad && input.action && !prevAction) enter(pad.id, 'standard');
      steps.update(pos);
      prevAction = input.action;
    },
    frameUpdate(frameDt) {
      time += frameDt;
      player.setSprinting(sprinting);
      player.place(pos, frameDt);
      dust.update(pos, frameDt);
      particles.update(frameDt);
      motes.update(frameDt);
      for (const strand of banderitas) updateBanderitas(strand, time);
      pads.forEach((pad, i) => {
        pad.position.y = 0.05 + Math.sin(time * 2.5 + i) * 0.04;
      });

      if (ctx.pressed('KeyN')) minimap.toggle();
      minimap.update(pos, heading, npcs.getPositions(), HUB_VIEW_SIZE);

      // Show sprint stamina bar only while draining or recovering so the hub stays clean at rest.
      ctx.hud.setStamina(stamina.value < 0.995 || sprinting ? stamina.value : null, stamina.exhausted);

      const pad = nearestPad();
      if ((pad?.id ?? null) !== helpPad) {
        helpPad = pad?.id ?? null;
        ctx.hud.setHelp(helpPad ? padHelp(helpPad) : HUB_HELP);
      }
      if (pad) {
        const modes = rolesOf(pad.id);
        if (ctx.pressed('Digit1', 'Numpad1')) enter(pad.id, 'standard');
        else if (ctx.pressed('Digit2', 'Numpad2')) enter(pad.id, 'it');
        else if (modes.includes('rumble') && ctx.pressed('Digit3', 'Numpad3')) enter(pad.id, 'rumble');
        const { title, roles } = GAME_CATALOG[pad.id];
        const others = modes.slice(1).map((r) => roleLabel(pad.id, r)).join(' or ');
        ctx.hud.setPrompt(
          `${title}: ${roles.standard.blurb} Or try ${others}.`,
          modes.map((role) => ({ label: roleButton(pad.id, role, ctx.bests), onPick: () => enter(pad.id, role) })),
        );
      } else {
        ctx.hud.setPrompt(null);
      }
      ctx.hud.setStatus(zoneAt(pos), ['Explore the barangay or step on a glowing pad.']);
    },
    cameraFocus: () => pos,
    dispose: () => {
      minimap.dispose();
      disposeObject(scene);
    },
  };
}
