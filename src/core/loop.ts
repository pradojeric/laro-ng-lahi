/**
 * Fixed-timestep simulation with a per-frame render callback.
 * Simulations stay deterministic regardless of display refresh rate.
 */
export function startLoop(
  fixedStep: (dt: number) => void,
  frame: (frameDt: number) => void,
  hz = 60,
): void {
  const step = 1 / hz;
  let accumulator = 0;
  let last = performance.now();

  const tick = (now: number) => {
    // rAF timestamps mark the frame start and can precede the initial performance.now(), giving a negative delta.
    const frameDt = Math.min(0.25, Math.max(0, (now - last) / 1000));
    last = now;
    accumulator += frameDt;
    while (accumulator >= step) {
      fixedStep(step);
      accumulator -= step;
    }
    frame(frameDt);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
