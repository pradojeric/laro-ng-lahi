import * as THREE from 'three';
import type { GameId, Vec2 } from '../core/types';
import { CharacterRig } from '../entities/character';
import { createLabelSprite } from '../entities/label-sprite';
import { boxMesh, createChalkLine, cylinderMesh, flatMaterial } from '../entities/props';
import { GAME_CATALOG } from '../games/catalog';
import { createSipaModel } from '../games/sipa/view';
import { makeGlove } from '../games/street-boxing/view';
import { createCan } from '../games/tumbang-preso/view';
import { Greeting, sidelineDistance } from './hub-invitation';
import { HUB_GAMES, type HubGame } from './hub-layout';
import { samplePlay } from './hub-plays';

const red = 0xe5493a;
const blue = 0x3276cf;
const shirts = [0x14a68c, 0xffb321, 0xac54cb, red];

function equipment(id: GameId): THREE.Object3D | undefined {
  if (id === 'sipa') return createSipaModel().root;
  if (id === 'tumbang-preso') {
    const slipper = new THREE.Group();
    const sole = boxMesh(0.48, 0.065, 0.22, 0x1875b8);
    slipper.add(sole);
    for (const side of [-1, 1]) {
      const strap = boxMesh(0.23, 0.05, 0.045, 0xffdc52);
      strap.position.set(0.04, 0.065, side * 0.05);
      strap.rotation.y = side * 0.5;
      slipper.add(strap);
    }
    return slipper;
  }
  if (id === 'sipa-ball' || id === 'dodge-ball') {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 10), flatMaterial(id === 'sipa-ball' ? red : 0xff9218));
    ball.castShadow = true;
    return ball;
  }
}

function markField(root: THREE.Group, id: GameId): void {
  function line(x: number, z: number, endX: number, endZ: number) {
    const chalk = createChalkLine({ x, z }, { x: endX, z: endZ }, 0.095);
    chalk.position.y = 0.04;
    root.add(chalk);
  }
  if (id === 'patintero') {
    for (const x of [-2.4, 0, 2.4]) line(x, -1.9, x, 1.9);
    for (const z of [-1.9, 0, 1.9]) line(-2.4, z, 2.4, z);
  } else if (id === 'tumbang-preso') line(-1.8, -1.7, -1.8, 1.7);
  else if (id === 'dodge-ball') line(0, -2, 0, 2);
  else if (id === 'agawan-base') {
    for (const side of [-1, 1]) {
      const pole = cylinderMesh(0.045, 0.055, 1.7, 0x956338);
      pole.position.set(side * 3.65, 0.85, 0);
      const flag = boxMesh(0.6, 0.38, 0.04, side < 0 ? red : blue);
      flag.position.set(side * 3.95, 1.47, 0);
      root.add(pole, flag);
    }
  }
}

function boxingGloves(rig: CharacterRig, color: number) {
  const gloves = [-1, 1].map(() => makeGlove(flatMaterial(color)));
  rig.group.add(...gloves);
  const targets: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];
  return (punch: number) => {
    gloves[0].position.set(-0.21, 0.95, 0.42 + punch * 0.52);
    gloves[1].position.set(0.25, 0.88, 0.42);
    gloves.forEach((glove, i) => glove.getWorldPosition(targets[i]));
    rig.reachArmsTo(targets, 0.11);
  };
}

function buildGroup(scene: THREE.Scene, game: HubGame, positions: Vec2[]) {
  const { id, pos } = game;
  const root = new THREE.Group();
  root.position.set(pos.x, 0, pos.z);
  scene.add(root);
  markField(root, id);
  const prop = equipment(id);
  const can = id === 'tumbang-preso' ? createCan() : undefined;
  const spares = can && prop ? [prop.clone(), prop.clone()] : [];
  if (can) root.add(can, ...spares);
  if (prop) root.add(prop);

  const actors = samplePlay(id, 0).actors.map((_, i) => {
    const team = id === 'street-boxing' || id === 'agawan-base' || id === 'patintero' || id === 'dodge-ball';
    const shirt = team ? (i < (id === 'street-boxing' ? 1 : 3) ? red : blue) : shirts[i];
    const rig = new CharacterRig({
      shirt, hairStyle: (['spiky', 'bob', 'parted'] as const)[i % 3],
      accessory: i % 3 === 0 ? 'headband' : undefined, accent: 0xffde71,
    });
    root.add(rig.group);
    const world = { ...pos };
    positions.push(world);
    return { rig, world, box: id === 'street-boxing' ? boxingGloves(rig, shirt) : undefined };
  });
  const title = createLabelSprite(GAME_CATALOG[id].title, { height: 0.72 });
  title.position.set(0, 2.9, 0);
  const bubble = createLabelSprite('Sali ka?', { height: 0.57, background: '#ffe286' });
  root.add(title, bubble);
  const greeting = new Greeting();

  return (player: Vec2, time: number, dt: number) => {
    const gap = sidelineDistance(game, player);
    bubble.visible = greeting.visible(gap, time);
    title.visible = gap < 5 && !bubble.visible;
    root.visible = gap < 24;
    if (!root.visible) return;

    const play = samplePlay(id, time);
    const speaker = id === 'taguan' ? play.actors[0] : play.actors[play.actors.length - 1];
    play.actors.forEach((pose, i) => {
      const { rig, box, world } = actors[i];
      world.x = pos.x + pose.x;
      world.z = pos.z + pose.z;
      rig.setGuardStance(!!pose.guard);
      rig.setCounting(!!pose.count);
      rig.setCrouch(!!pose.crouch, dt);
      rig.setThrowCharge(pose.throw ?? 0);
      rig.place(pose, dt, pose.face);
      if (pose.kick) rig.kickPose(pose.kick);
      if (bubble.visible && pose === speaker && !box && !pose.throw && !pose.count && !pose.crouch) {
        rig.wavePose(time);
      }
      box?.(pose.punch ?? 0);
    });
    bubble.position.set(speaker.x, 2.35, speaker.z);
    if (prop && play.prop) {
      prop.position.set(play.prop.x, play.prop.y, play.prop.z);
      prop.rotation.y = play.spin ?? time * 5;
    }
    if (can) {
      play.spareSlippers?.forEach((p, i) => spares[i].position.set(p.x, p.y, p.z));
      can.rotation.z = -(play.tilt ?? 0);
      can.position.set(1.55 + Math.sin(can.rotation.z) * -0.2, 0.22, 0);
    }
  };
}

export class HubPerformers {
  readonly positions: Vec2[] = [];
  private readonly groups;

  constructor(scene: THREE.Scene) {
    this.groups = HUB_GAMES.map((game) => buildGroup(scene, game, this.positions));
  }

  update(player: Vec2, time: number, dt: number): void {
    for (const update of this.groups) update(player, time, dt);
  }
}
