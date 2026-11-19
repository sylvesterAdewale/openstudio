import fc from 'fast-check';
import { cubicBezier, spring } from 'motion';
import { describe, expect, it } from 'vitest';
import { bezierEasing, springGeneratorOptions, type CubicBezier } from '../src/index.js';

// Curves a user is likely to hit: Motion's named ones, overshoot, and near-flat slopes
// where Newton-Raphson alone fails and the bisection fallback has to take over.
const CURVES: CubicBezier[] = [
  [0.42, 0, 1, 1],
  [0, 0, 0.58, 1],
  [0.42, 0, 0.58, 1],
  [0.34, 1.56, 0.64, 1],
  [0.68, -0.6, 0.32, 1.6],
  [1, 0, 0, 1],
  [0, 1, 1, 0],
  [0.99, 0, 0.01, 1],
];

describe('bezierEasing', () => {
  it('agrees with the curve Motion runs, to 3 decimals', () => {
    for (const curve of CURVES) {
      const ours = bezierEasing(curve);
      const motion = cubicBezier(...curve);
      for (let i = 0; i <= 100; i++) {
        const x = i / 100;
        expect(ours(x), `${curve.join(',')} at ${x}`).toBeCloseTo(motion(x), 3);
      }
    }
  });

  it('agrees with Motion for any curve with x inside 0..1', () => {
    const unit = fc.double({ min: 0, max: 1, noNaN: true });
    const free = fc.double({ min: -1, max: 2, noNaN: true });
    fc.assert(
      fc.property(unit, free, unit, free, unit, (x1, y1, x2, y2, x) => {
        const curve: CubicBezier = [x1, y1, x2, y2];
        expect(bezierEasing(curve)(x)).toBeCloseTo(cubicBezier(...curve)(x), 3);
      }),
    );
  });

  it('starts at 0 and ends at 1, whatever the curve', () => {
    for (const curve of CURVES) {
      expect(bezierEasing(curve)(0)).toBe(0);
      expect(bezierEasing(curve)(1)).toBe(1);
    }
  });
});

describe('springGeneratorOptions', () => {
  it('converts seconds to the milliseconds the generator takes, and settles on time', () => {
    const options = springGeneratorOptions({ duration: 0.6, bounce: 0.2 });
    expect(options).toEqual({ keyframes: [0, 1], duration: 600, bounce: 0.2 });
    // The sample values recorded in ADR-006.
    const gen = spring(options);
    expect(gen.next(100).value).toBeCloseTo(0.498, 2);
    expect(gen.next(300).value).toBeCloseTo(1.009, 2);
    expect(gen.next(600).done).toBe(true);
  });
});
