import { describe, expect, it } from 'vitest';
import { strokeDenseWorldPaths } from '../src/render2d/paint';
import { makeView } from '../src/render2d/geometry';

function recordingContext() {
  const strokes: Array<{ alpha: number; width: number }> = [];
  const ctx = {
    globalAlpha: 1,
    lineWidth: 1,
    save() {},
    restore() {},
    rect() {},
    clip() {},
    beginPath() {},
    setLineDash() {},
    moveTo() {},
    lineTo() {},
    stroke() {
      strokes.push({ alpha: this.globalAlpha, width: this.lineWidth });
    },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, strokes };
}

describe('streamline painting', () => {
  it('batches strokes and gently attenuates crowded screen-space regions', () => {
    const { ctx, strokes } = recordingContext();
    const view = makeView({ xMin: -1, xMax: 1, yMin: -1, yMax: 1 }, 0, 0, 200, 200);
    const paths = Array.from({ length: 20 }, (_, index) => ({
      points: [[0, 0], [0.8, (index - 10) * 0.005]],
      width: 1,
      alpha: 0.8,
    }));
    strokeDenseWorldPaths(ctx, view, paths, '#000');
    // At most eighteen batched strokes per curve, not one per tiny segment.
    expect(strokes.length).toBeLessThanOrEqual(paths.length * 18);
    expect(strokes.length).toBeGreaterThan(0);
    expect(Math.min(...strokes.map((stroke) => stroke.alpha))).toBeGreaterThanOrEqual(0.8 * 0.84 - 1e-9);
    expect(Math.min(...strokes.map((stroke) => stroke.alpha))).toBeLessThan(0.8 * 0.93);
    expect(Math.min(...strokes.map((stroke) => stroke.width))).toBeLessThan(0.97);
  });

  it('fades a trajectory smoothly into a nearby equilibrium', () => {
    const { ctx, strokes } = recordingContext();
    const view = makeView({ xMin: -1, xMax: 1, yMin: -1, yMax: 1 }, 0, 0, 200, 200);
    strokeDenseWorldPaths(
      ctx,
      view,
      [{ points: [[0, 0], [0.01, 0]], width: 1, alpha: 0.8 }],
      '#000',
      [[0, 0]],
    );
    expect(Math.min(...strokes.map((stroke) => stroke.alpha))).toBeLessThan(0.45);
  });
});
