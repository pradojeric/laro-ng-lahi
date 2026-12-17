import type { Role } from '../../core/types';
import { Footsteps } from '../../core/audio';
import { disposeObject, type GameScene, type SceneContext } from '../../core/scene-manager';
import { OcclusionCutout } from '../../entities/occlusion-cutout';
import { feedback, outcomeText, summary } from './feedback';
import { createMatch, simulating } from './match';
import { createTaguanState, seekerTuning, taguanStars } from './sim';
import { TaguanView } from './view';

export function createTaguan(ctx: SceneContext, role: Role): GameScene {
  const asSeeker = role === 'it';
  const state = createTaguanState(asSeeker ? 'seeker' : 'hider');
  const match = createMatch(state);
  const view = new TaguanView(asSeeker);
  const player = () => asSeeker ? state.seeker : state.hiders[0];
  const focus = () => asSeeker || simulating(state) ? player().pos : (state.runner ?? state.hiders[0]).pos;
  const cutout = new OcclusionCutout(focus).add(...view.props);
  const steps = new Footsteps(ctx.audio);
  let finished = false;
  let recap = 0;
  let skippedThisFrame = false;

  ctx.hud.setHelp(asSeeker
    ? 'WASD / arrows to move · Mouse to look · Tag or beat two hiders to base · Esc to pause'
    : 'WASD / arrows to move · Shift to sprint · Hold C / Space near crates or hedges to hide · Esc to pause');

  function finish() {
    finished = true;
    const stars = taguanStars(state);
    ctx.hud.setBanner(null);
    ctx.hud.setStatus('', []);
    ctx.hud.setStamina(null);
    ctx.finishGame({
      gameId: 'taguan', role, won: stars > 0, score: state.rounds, stars,
      headline: asSeeker ? 'Two hiders safe!' : 'Two hiders out!',
      lines: [...summary(state), `Rounds won · ${state.rounds}`, `Level reached · ${state.level + 1}`],
    });
  }

  return {
    id: 'taguan', scene: view.scene, cutout, viewSize: 11, tune: 'sneak',
    fixedUpdate(dt, input) {
      if (finished || skippedThisFrame) return;
      if (recap > 0) {
        recap = Math.max(0, recap - dt);
        return;
      }
      const skipping = simulating(state);
      skippedThisFrame = skipping;
      const count = Math.ceil(state.countLeft);
      const previousRunner = state.runner;
      const events = match.advance(dt, input);
      if (events.includes('over')) {
        ctx.hud.flash('danger');
        finish();
        return;
      }
      if (events.includes('roundWon')) {
        recap = 1.8;
        ctx.audio.play('point');
        ctx.audio.setTune('sneak');
        ctx.hud.bump();
        ctx.hud.flash('gold');
        view.onRoundWon(asSeeker);
        return;
      }
      if (skipping) return;
      if (events.includes('seekStart')) {
        ctx.hud.toast('Handa na! Here I come!');
        ctx.audio.play('whistle');
      }
      if (events.includes('point')) {
        const tagged = state.outcome === 'caught';
        if (tagged && previousRunner) view.onCaught(state.hiders.indexOf(previousRunner));
        ctx.hud.toast(outcomeText[state.outcome!]);
        ctx.audio.play(tagged || state.outcome === 'pung' ? 'tag' : 'point');
        ctx.audio.setTune('sneak');
      }
      if (events.includes('spotted')) {
        ctx.audio.play('spotted');
        ctx.audio.setTune('game');
        ctx.fx.shake(0.3);
        ctx.hud.flash(asSeeker ? 'gold' : 'danger');
        view.onSpotted(state.hiders.indexOf(state.runner!));
      }
      if (asSeeker && events.includes('clue')) ctx.audio.play('tick');
      steps.update(player().pos);
      if (state.phase === 'counting' && count !== Math.ceil(state.countLeft) && count <= 4) ctx.audio.play('tick', 0.5);
    },
    frameUpdate(frameDt) {
      skippedThisFrame = false;
      if (finished) return;
      if (!simulating(state)) view.sync(state, frameDt);
      const coneShown = asSeeker && (state.phase === 'seeking' || state.phase === 'racing');
      cutout.setCone(coneShown ? {
        origin: state.seeker.pos, facing: state.seeker.facing,
        halfAngle: seekerTuning(state).visionHalfAngle, reach: view.coneReach,
      } : null);
      const me = state.hiders[0];
      const playing = !asSeeker && !me.outcome && (!state.runner || state.runner === me);
      ctx.hud.setStamina(playing ? me.stamina.value : null, me.stamina.exhausted);
      const { banner, lines } = feedback(state);
      ctx.hud.setBanner(recap ? 'Panalo! Round won' : banner);
      ctx.hud.setStatus('Taguan', recap ? summary(state) : lines);
    },
    cameraFocus: focus,
    dispose: () => disposeObject(view.scene),
  };
}
