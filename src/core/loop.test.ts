import { afterEach, describe, expect, it, vi } from 'vitest';
import { startLoop } from './loop';

describe('startLoop', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('never reports a negative frame delta when rAF time precedes the start time', () => {
    const callbacks: FrameRequestCallback[] = [];
    vi.stubGlobal('performance', { now: () => 1000 });
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      callbacks.push(cb);
      return callbacks.length;
    });

    const frames: number[] = [];
    startLoop(() => {}, (dt) => frames.push(dt));

    callbacks.shift()!(995); // frame start 5 ms before the loop was created
    callbacks.shift()!(1011);

    expect(frames[0]).toBe(0);
    expect(frames[1]).toBeCloseTo(0.016);
  });
});
