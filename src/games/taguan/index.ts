import type { InputCommand, Role } from '../../core/types';
import type { GameScene, SceneContext } from '../../core/scene-manager';
import { disposeObject } from '../../core/scene-manager';
import { NavGrid } from '../../entities/nav-grid';
import { starLine } from '../../ui/stars';
import { SeekerBrain } from './ai';
import { HiderBrain } from './hider-ai';
import { hidingSpots, MAP_HALF, OBSTACLE_BOXES } from './map';
import {
  canSee, createTaguanState, HIDER_ID, MAX_LEVEL, SEEKER_ID, seekerTuning, stepTaguan, taguanStars, TUNING, visionFor,
  type TaguanOutcome, type TaguanState,
} from './sim';
import { TaguanView } from './view';
import { Footsteps } from '../../core/audio';
import { OcclusionCutout } from '../../entities/occlusion-cutout';

/** Toast when the player wins a round, by how it was won. */
const ROUND_WON: Record<TaguanOutcome, string> = {
  saved: 'Save! Next round: the seeker gets sharper.',
  survived: 'Never found you! Next round: the seeker gets sharper.',
  caught: 'Huli ka! Caught them. Next round: the hider gets sneakier.',
  pung: 'Pung! Beat them to base. Next round: the hider gets sneakier.',
};

/** Result card when the player loses a round, by how it was lost. */
const RUN_OVER: Record<TaguanOutcome, { headline: string; line: string }> = {
  caught: { headline: 'Huli ka! (Caught!)', line: 'The seeker tagged you.' },
  pung: { headline: 'Pung! (Spotted!)', line: 'The seeker reached base before you did.' },
  saved: { headline: 'Save! (The hider got home)', line: 'The hider touched base before you found them.' },
  survived: { headline: 'Taguan! (Never found)', line: 'The hider stayed hidden the whole time.' },
};

function hiderLines(state: TaguanState): string[] {
  const goal = state.phase === 'counting' || state.hider.leftBase
    ? 'Touch base to win the round, or stay hidden'
    : `Get at least ${TUNING.leaveDistance} m from base first`;
  let stance = '';
  if (state.hidden) stance = 'Crouched in cover: hard to spot';
  else if (state.crouching) stance = 'Crouching (find a hedge or crates)';
  else if (state.sprinting) stance = 'Sprinting: the seeker can hear you!';
  return [state.phase === 'counting' ? 'Seeker is counting' : `Hide for: ${Math.ceil(state.seekLeft)}s`, goal,
    ...(stance ? [stance] : [])];
}

function seekerLines(state: TaguanState): string[] {
  if (state.phase === 'counting') return ['Eyes closed: the hider is hiding', 'Listen for footsteps…'];
  const goal = state.phase === 'racing' ? 'Beat them to base, or tag them!' : 'Find the hider: watch for dust rings';
  return [`Find them in: ${Math.ceil(state.seekLeft)}s`, goal];
}

function banner(state: TaguanState, asSeeker: boolean): string | null {
  const count = Math.ceil(state.countLeft);
  if (state.phase === 'counting') {
    return asSeeker ? `Round ${state.rounds + 1}: counting... ${count}` : `Round ${state.rounds + 1}: counting... ${count}. Hide!`;
  }
  if (state.phase === 'racing') return asSeeker ? 'Nakita kita! Race to base!' : 'Spotted! Race to base!';
  return null;
}

export function createTaguan(ctx: SceneContext, role: Role): GameScene {
  const asSeeker = role === 'it';
  const state = createTaguanState(asSeeker ? 'seeker' : 'hider');
  const nav = new NavGrid(-MAP_HALF, -MAP_HALF, MAP_HALF, MAP_HALF, 0.5, OBSTACLE_BOXES, TUNING.agentRadius + 0.1);
  const spots = hidingSpots();
  const newBrain = () => (asSeeker ? new HiderBrain(nav, spots) : new SeekerBrain(nav, spots));
  let brain = newBrain();
  const view = new TaguanView(asSeeker);
  // Only the player's own character shows through props: a computer hider must stay hidden.
  const cutout = new OcclusionCutout(() => (asSeeker ? state.seeker.pos : state.hider.pos)).add(...view.props);
  const steps = new Footsteps(ctx.audio);
  let finished = false;
  let lastCount = Math.ceil(state.countLeft);

  /** As seeker you only see the hider inside your cone, or once you've spotted them. */
  const hiderVisible = (): boolean => {
    if (!asSeeker || state.phase === 'racing' || state.phase === 'over') return true;
    return state.phase === 'seeking' && canSee(state.seeker, state.hider.pos, OBSTACLE_BOXES, visionFor(state));
  };

  ctx.hud.setHelp(asSeeker
    ? 'WASD / arrows: move · Mouse: look · Spot the hider, then beat them to base · Esc: back'
    : 'WASD / arrows: move · Shift: sprint (loud!) · Hold C / Space by a hedge or crates: crouch · Esc: back');

  const finish = (): void => {
    const stars = taguanStars(state);
    const end = RUN_OVER[state.outcome ?? 'caught'];
    ctx.finishGame({
      gameId: 'taguan',
      role,
      won: stars > 0,
      headline: stars > 0 ? `Panalo! (${state.rounds} ${state.rounds === 1 ? 'round' : 'rounds'} won)` : end.headline,
      lines: [end.line, `Rounds won: ${state.rounds}`, `Level reached: ${state.level + 1}`],
      score: state.rounds,
      stars,
    });
  };

  return {
    id: 'taguan',
    scene: view.scene,
    cutout,
    viewSize: 11,
    tune: 'sneak',
    fixedUpdate(dt, input) {
      const ai: InputCommand = brain.think(state, dt);
      const inputs = asSeeker ? { [HIDER_ID]: ai, [SEEKER_ID]: input } : { [HIDER_ID]: input, [SEEKER_ID]: ai };
      const events = stepTaguan(state, inputs, dt);
      if (events.includes('seekStart')) {
        ctx.hud.toast(asSeeker ? 'Handa na? Here I come!' : 'Handa na! Here I come!');
        ctx.audio.play('whistle');
      }
      if (events.includes('spotted')) {
        ctx.audio.play('spotted');
        ctx.audio.setTune('game');
        ctx.fx.shake(0.3);
        ctx.hud.flash(asSeeker ? 'gold' : 'danger');
        view.onSpotted();
      }
      if (events.includes('roundWon')) {
        brain = newBrain();
        ctx.hud.toast(ROUND_WON[state.outcome ?? 'saved']);
        if (state.outcome === 'caught') {
          ctx.audio.play('tag');
          view.onCaught();
        }
        ctx.audio.play('point');
        ctx.audio.setTune('sneak');
        ctx.hud.bump();
        ctx.hud.flash('gold');
        view.onRoundWon(asSeeker);
      }
      if (events.includes('over') && (state.outcome === 'caught' || state.outcome === 'saved')) {
        ctx.audio.play('tag');
        if (state.outcome === 'caught') view.onCaught();
        ctx.fx.shake(0.6);
        ctx.fx.hitStop(0.2);
        ctx.hud.flash('danger');
      }
      steps.update(asSeeker ? state.seeker.pos : state.hider.pos);
      if (state.sprinting && state.noise.radius > 0) view.onNoise(state);
      const count = Math.ceil(state.countLeft);
      if (state.phase === 'counting' && count !== lastCount && count <= 3) ctx.audio.play('tick', 0.5);
      lastCount = count;
      if (state.phase === 'over' && !finished) {
        finished = true;
        finish();
      }
    },
    frameUpdate(frameDt) {
      view.sync(state, frameDt, hiderVisible());
      // As seeker, houses and trees never hide what your vision cone covers.
      const coneShown = asSeeker && (state.phase === 'seeking' || state.phase === 'racing');
      cutout.setCone(coneShown ? {
        origin: state.seeker.pos,
        facing: state.seeker.facing,
        halfAngle: seekerTuning(state).visionHalfAngle,
        reach: view.coneReach,
      } : null);
      ctx.hud.setStamina(asSeeker ? null : state.stamina.value, state.stamina.exhausted);
      ctx.hud.setBanner(banner(state, asSeeker));
      ctx.hud.setStatus('Taguan', [
        `Rounds won: ${state.rounds}  ${starLine(taguanStars(state))}`,
        `Level: ${state.level + 1}${state.level >= MAX_LEVEL ? ' (max)' : ''}`,
        ...(asSeeker ? seekerLines(state) : hiderLines(state)),
      ]);
    },
    cameraFocus: () => (asSeeker ? state.seeker.pos : state.hider.pos),
    dispose: () => disposeObject(view.scene),
  };
}
