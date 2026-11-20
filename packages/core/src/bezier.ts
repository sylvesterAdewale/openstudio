import type { CubicBezier } from './animation.js';

/**
 * A CSS-style cubic bezier easing: the curve runs from (0, 0) to (1, 1) through the two
 * control points, and the easing maps progress `x` (time) to `y` (value). Solving for the
 * curve parameter uses Newton-Raphson, falling back to bisection where the slope is too flat
 * for Newton to converge (task 2.18).
 */
export function bezierEasing([x1, y1, x2, y2]: CubicBezier): (x: number) => number {
  // Linear curves need no solving, and are exact.
  if (x1 === y1 && x2 === y2) return (x) => x;

  // Polynomial coefficients of B(t) = ((a t + b) t + c) t for each axis.
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  const curveX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const curveY = (t: number) => ((ay * t + by) * t + cy) * t;
  const slopeX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;

  // Tight: where the curve is nearly flat in x (a handle at x = 1), a small error in x is a
  // large one in t, and so in the value.
  const EPSILON = 1e-12;
  const solveT = (x: number): number => {
    let t = x;
    for (let i = 0; i < 8; i++) {
      const error = curveX(t) - x;
      if (Math.abs(error) < EPSILON) return t;
      const slope = slopeX(t);
      if (Math.abs(slope) < 1e-6) break;
      t -= error / slope;
    }
    // Bisection: x(t) is monotonic on [0, 1] because x1 and x2 lie in [0, 1].
    let lo = 0;
    let hi = 1;
    t = x;
    for (let i = 0; i < 60; i++) {
      const value = curveX(t);
      if (Math.abs(value - x) < EPSILON) return t;
      if (value < x) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return t;
  };

  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    return curveY(solveT(x));
  };
}
