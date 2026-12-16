import type { InputCommand, Role } from '../../core/types';
import type { GameScene, SceneContext } from '../../core/scene-manager';
import { disposeObject } from '../../core/scene-manager';
import { clamp } from '../../core/vec2';
import { Footsteps } from '../../core/audio';
import { OcclusionCutout } from '../../entities/occlusion-cutout';
import { starLine } from '../../ui/stars';
import { AgawanBrain } from './ai';
import {
  agawanScore, agawanStars, canTag, createAgawanState, getPlayer, isCarrier, MAX_LEVEL,
  PLAYER_ID, stepAgawan, type AgawanEvent, type AgawanState,
} from './sim';
import { AgawanBaseView } from './view';

function statusLines(s: AgawanState): string[] {
  const player = getPlayer(s);
  const stars = agawanStars(s);
  const score = agawanScore(s);
  const level = `Pace: ${s.level + 1}${s.level >= MAX_LEVEL ? ' (max)' : ''}`;
  const time = `Time: ${Math.ceil(s.timeLeft)}s`;
  const bluePrisoners = s.participants.filter((p) => p.team === 'blue' && p.status === 'prisoner').length;
  const redPrisoners = s.participants.filter((p) => p.team === 'red' && p.status === 'prisoner').length;

  const activeReds = s.participants.filter((p) => p.team === 'red' && p.status === 'active');
  const charged = player.status === 'active' && activeReds.some((r) => canTag(s.arena, player, r));

  let hint: string;
  if (player.status === 'prisoner') {
    hint = 'Captured! Wait for a teammate to rescue you';
  } else if (isCarrier(s, player)) {
    hint = 'You have the Red flag! Bring it to Blue Base!';
  } else if (s.flags.blue.holder !== null) {
    hint = 'Red has our flag! Tag the carrier!';
  } else if (!s.flags.blue.atBase) {
    hint = 'Our flag is down! Touch it to send it home';
  } else if (s.flags.red.holder === null && !s.flags.red.atBase) {
    hint = 'Red flag dropped! Grab it and bring it home';
  } else if (bluePrisoners > 0) {
    hint = `Teammate captured! Rescue at Red Prison`;
  } else if (charged) {
    hint = 'Charged! Tag green-ringed enemies, or grab the Red flag';
  } else {
    hint = 'Touch Blue Base to charge, or grab the Red flag!';
  }

  const lines = [
    `Points: ${score}  ${starLine(stars)}`,
    `Bases: Blue ${s.blueScore} - ${s.redScore} Red`,
    `Your Tags: ${s.playerTags} · Rescues: ${s.playerRescues}`,
  ];
  if (bluePrisoners > 0 || redPrisoners > 0) {
    lines.push(`Prisoners: Blue ${bluePrisoners} · Red ${redPrisoners}`);
  }
  lines.push(`${level} · ${time}`, hint);
  return lines;
}

export function createAgawanBase(ctx: SceneContext, role: Role): GameScene {
  // The usual role slot is 3v3; the "it" slot is the 5v5 mode.
  const state = createAgawanState(role === 'it' ? 5 : 3);
  const brains = state.participants
    .filter((p) => !p.isPlayer)
    .map((p, i) => new AgawanBrain(p.id, (i % 3) * 0.05));
  const view = new AgawanBaseView(state);
  const steps = new Footsteps(ctx.audio);
  const cutout = new OcclusionCutout(() => getPlayer(state).pos).add(...view.props);

  let finished = false;
  let time = 0;
  let lastSecond = Math.ceil(state.timeLeft);

  ctx.hud.setHelp('WASD / arrows: run · Shift: sprint · Space: dodge · Esc: back');

  const handleEvent = (e: AgawanEvent): void => {
    switch (e.kind) {
      case 'tagged': {
        view.onTagged(e.actorId, e.targetId, e.at, e.team);
        const playerTaggedSomeone = e.actorId === PLAYER_ID;
        const playerGotTagged = e.targetId === PLAYER_ID;
        if (playerTaggedSomeone) {
          ctx.audio.play('tag');
          ctx.audio.play('point', 0.85);
          ctx.fx.shake(0.32);
          ctx.fx.hitStop(0.11);
          ctx.hud.bump();
          ctx.hud.flash('gold');
          ctx.hud.toast('Huli! Sent to Blue Prison!');
        } else if (playerGotTagged) {
          ctx.audio.play('tag');
          ctx.fx.shake(0.5);
          ctx.fx.hitStop(0.14);
          ctx.hud.flash('danger');
          ctx.hud.toast('Tagged! Sent to Red Prison — wait for rescue.');
        } else if (e.team === 'blue') {
          ctx.audio.play('tag', 0.55);
          ctx.hud.toast('Teammate tagged a Red player!');
        } else {
          ctx.audio.play('thud', 0.55);
          ctx.hud.toast('A teammate was captured! Rescue them!');
        }
        break;
      }
      case 'rescued': {
        view.onRescued(e.actorId, e.targetId, e.at);
        if (e.actorId === PLAYER_ID) {
          ctx.audio.play('pickup');
          ctx.audio.play('point', 0.7);
          ctx.hud.bump();
          ctx.hud.flash('gold');
          ctx.hud.toast('Teammate rescued! +1 point');
        } else if (e.targetId === PLAYER_ID) {
          ctx.audio.play('pickup');
          ctx.hud.flash('gold');
          ctx.hud.toast('Rescued! Run back to Blue Base to recharge!');
        } else if (e.team === 'blue') {
          ctx.audio.play('pickup', 0.6);
        } else {
          ctx.audio.play('spotted', 0.45);
        }
        break;
      }
      case 'captured': {
        view.onCaptured(e.actorId, e.at, e.team);
        ctx.fx.hitStop(0.16);
        if (e.team === 'blue') {
          ctx.audio.play('point');
          ctx.audio.play('whistle', 0.7);
          ctx.fx.shake(0.35);
          ctx.hud.bump();
          ctx.hud.flash('gold');
          ctx.hud.toast(e.wipeout ? 'All Red captured! Blue wins the round!' : 'Flag home! Blue scores!');
        } else {
          ctx.audio.play('thud');
          ctx.fx.shake(0.42);
          ctx.hud.flash('danger');
          ctx.hud.toast(e.wipeout ? 'All Blue captured! Red takes the round.' : 'Red brought our flag home!');
        }
        break;
      }
      case 'flagTaken': {
        view.onFlagTaken(e.actorId, e.at, e.team);
        if (e.actorId === PLAYER_ID) {
          ctx.audio.play('pickup');
          ctx.hud.flash('gold');
          ctx.hud.toast('You have the flag! Bring it home!');
        } else if (e.team === 'blue') {
          ctx.audio.play('pickup', 0.6);
          ctx.hud.toast('A teammate has the Red flag! Cover them!');
        } else {
          ctx.audio.play('spotted', 0.6);
          ctx.hud.toast('Red took our flag! Stop the carrier!');
        }
        break;
      }
      case 'flagDropped': {
        view.onFlagDropped(e.at);
        ctx.hud.toast(e.team === 'blue' ? 'Flag dropped! Grab it again!' : 'Red dropped our flag! Touch it to send it home!');
        break;
      }
      case 'flagReturned': {
        view.onFlagReturned(e.at, e.team);
        if (e.team === 'blue') {
          ctx.audio.play('pickup', 0.6);
          ctx.hud.toast('Our flag is back at Blue Base!');
        } else {
          ctx.hud.toast('Red sent their flag home.');
        }
        break;
      }
      case 'recharged': {
        view.onRecharged(e.at, e.team);
        if (e.actorId === PLAYER_ID) {
          ctx.audio.play('pickup', 0.65);
          ctx.hud.toast('Base touched! Tag power charged!');
        }
        break;
      }
      case 'dodged': {
        const actor = state.participants.find((p) => p.id === e.actorId);
        if (actor) view.onDodged(actor);
        if (e.actorId === PLAYER_ID) ctx.audio.play('whoosh', 0.55);
        break;
      }
      case 'timeUp':
        break;
    }
  };

  const finish = (): void => {
    const stars = agawanStars(state);
    const score = agawanScore(state);
    const lines = [
      `Base score: Blue ${state.blueScore} - ${state.redScore} Red`,
      `Your tags: ${state.playerTags} · Rescues: ${state.playerRescues}`,
      `Total points: ${score}`,
    ];
    ctx.finishGame({
      gameId: 'agawan-base',
      role,
      won: stars > 0,
      headline: stars > 0 ? 'Panalo! (You win!)' : 'Talo! (Time up)',
      lines,
      score,
      stars,
    });
  };

  return {
    id: 'agawan-base',
    scene: view.scene,
    cutout,
    viewSize: 10.5,
    tune: 'game',
    fixedUpdate(dt, input) {
      const inputs: Record<string, InputCommand> = { [PLAYER_ID]: input };
      for (const brain of brains) {
        inputs[brain.participantId] = brain.think(state, dt);
      }
      for (const e of stepAgawan(state, inputs, dt)) handleEvent(e);

      const player = getPlayer(state);
      if (player.status === 'active') steps.update(player.pos);

      const second = Math.ceil(state.timeLeft);
      if (second !== lastSecond && second <= 5 && second > 0) ctx.audio.play('tick', 0.6);
      lastSecond = second;

      if (state.over && !finished) {
        finished = true;
        finish();
      }
    },
    frameUpdate(frameDt) {
      time += frameDt;
      view.sync(state, frameDt, time);
      const player = getPlayer(state);
      ctx.hud.setStamina(player.status === 'active' ? player.stamina.value : null, player.stamina.exhausted);
      ctx.hud.setStatus('Agawan Base', statusLines(state), state.timeLeft < 10);
    },
    cameraFocus: () => {
      const p = getPlayer(state).pos;
      const { halfWidth, halfLength } = state.arena;
      return {
        x: clamp(p.x * 0.55, -halfWidth * 0.45, halfWidth * 0.45),
        z: clamp(p.z * 0.78, -halfLength * 0.75, halfLength * 0.75),
      };
    },
    dispose: () => disposeObject(view.scene),
  };
}
