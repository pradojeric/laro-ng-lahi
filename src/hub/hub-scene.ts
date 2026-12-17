import type { GameId, Role, Vec2 } from '../core/types';
import type { GameScene, SceneContext } from '../core/scene-manager';
import { disposeObject } from '../core/scene-manager';
import { createStage } from '../core/stage';
import { clamp } from '../core/vec2';
import { createStamina, stepStamina } from '../core/stamina';
import { resolveCircle } from '../entities/collision';
import { CharacterRig } from '../entities/character';
import { updateBanderitas } from '../entities/ambient';
import { GAME_CATALOG } from '../games/catalog';
import type { BestScores } from '../core/best-scores';
import { starLine } from '../ui/stars';
import { Footsteps } from '../core/audio';
import { DustTrail, Particles } from '../entities/particles';
import { OcclusionCutout } from '../entities/occlusion-cutout';
import { HubInvitation, modesFor } from './hub-invitation';
import { HubPerformers } from './hub-performers';
import { HUB_BOUNDS, HUB_COLLIDERS, HUB_SPAWN, zoneAt } from './hub-layout';
import { buildHubScenery } from './hub-scenery';
import { HubNpcs } from './hub-npcs';
import { HubMinimap } from './hub-minimap';

const WALK_SPEED = 5.2;
const SPRINT_SPEED = 8.4;
const PLAYER_RADIUS = 0.35;
const HUB_VIEW_SIZE = 18;

function roleLabel(id: GameId, role: Role): string {
  const { roles } = GAME_CATALOG[id];
  return role === 'rumble' ? roles.rumble?.label ?? '' : roles[role].label;
}

const HUB_HELP = 'WASD / arrows: walk · Shift: sprint · E: interact · N: map · M: mute';

function modeHelp(id: GameId): string {
  const keys = modesFor(id).map((role, i) => `${i === 0 ? '1 / E' : i + 1}: ${roleLabel(id, role)}`);
  return `${keys.join(' · ')} · Walk away to cancel`;
}

function roleButton(id: GameId, role: Role, bests: BestScores): string {
  const best = bests.get(id, role);
  return `${modesFor(id).indexOf(role) + 1}: ${roleLabel(id, role)}${best ? ` (best ${best.score}) ${starLine(best.stars)}` : ''}`;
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
  const { props, banderitas, motes } = buildHubScenery(scene);
  const performers = new HubPerformers(scene);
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
  let time = 0;
  const invitation = new HubInvitation((id, role) => {
    ctx.audio.play('pickup');
    ctx.enterGame(id, role);
  });
  let displayed = '';
  ctx.hud.setHelp(HUB_HELP);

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
      const separated = npcs.separatePlayer(next, PLAYER_RADIUS, performers.positions);
      const solved = resolveCircle(separated, PLAYER_RADIUS, HUB_COLLIDERS);
      pos = { x: clamp(solved.x, -HUB_BOUNDS, HUB_BOUNDS), z: clamp(solved.z, -HUB_BOUNDS, HUB_BOUNDS) };

      npcs.update(dt, pos);
      steps.update(pos);
    },
    frameUpdate(frameDt) {
      time += frameDt;
      player.setSprinting(sprinting);
      player.place(pos, frameDt);
      dust.update(pos, frameDt);
      particles.update(frameDt);
      motes.update(frameDt);
      for (const strand of banderitas) updateBanderitas(strand, time);
      performers.update(pos, time, frameDt);
      invitation.approach(pos);

      if (ctx.pressed('KeyN')) minimap.toggle();
      minimap.update(pos, heading, npcs.getPositions(), HUB_VIEW_SIZE);

      // Show sprint stamina bar only while draining or recovering so the hub stays clean at rest.
      ctx.hud.setStamina(stamina.value < 0.995 || sprinting ? stamina.value : null, stamina.exhausted);

      // Consume fresh presses only, so holding Interact cannot accept the invitation.
      if (ctx.pressed('KeyE', 'Space', 'KeyC')) invitation.interact();
      else if (ctx.pressed('Digit1', 'Numpad1')) invitation.choose('standard');
      else if (ctx.pressed('Digit2', 'Numpad2')) invitation.choose('it');
      else if (ctx.pressed('Digit3', 'Numpad3')) invitation.choose('rumble');

      ctx.hud.setStatus(zoneAt(pos), ['Approach a group to join a game.']);
      const id = invitation.nearby?.id;
      const key = id ? id + invitation.open : '';
      if (key === displayed) return;
      displayed = key;
      ctx.hud.setHelp(id && invitation.open ? modeHelp(id) : HUB_HELP);
      if (!id) {
        ctx.hud.setPrompt(null);
      } else if (!invitation.open) {
        ctx.hud.setPrompt(GAME_CATALOG[id].title, [
          { label: 'E · Interact', onPick: () => invitation.interact() },
        ]);
      } else {
        ctx.hud.setPrompt(
          `${GAME_CATALOG[id].title} · Sali ka?`,
          modesFor(id).map((role) => ({
            label: roleButton(id, role, ctx.bests),
            onPick: () => invitation.choose(role),
          })),
        );
      }
    },
    cameraFocus: () => pos,
    dispose: () => {
      minimap.dispose();
      disposeObject(scene);
    },
  };
}
