import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  applySplices,
  mapOffset,
  SpliceError,
  validateSplices,
  type Splice,
} from '../src/index.js';

const SRC = '<section className="py-24">\n  <h1>Hello</h1>\n</section>\n';

describe('applySplices', () => {
  it('replaces only the given range', () => {
    const start = SRC.indexOf('py-24');
    const { code } = applySplices(SRC, [{ start, end: start + 5, text: 'py-32 px-6' }]);
    expect(code).toBe('<section className="py-32 px-6">\n  <h1>Hello</h1>\n</section>\n');
  });

  it('applies several splices regardless of the order given', () => {
    const open = SRC.indexOf('section');
    const close = SRC.lastIndexOf('section');
    const splices: Splice[] = [
      { start: close, end: close + 7, text: 'motion.section' },
      { start: open, end: open + 7, text: 'motion.section' },
    ];
    const { code } = applySplices(SRC, splices);
    expect(code).toBe('<motion.section className="py-24">\n  <h1>Hello</h1>\n</motion.section>\n');
  });

  it('returns the input unchanged for no splices', () => {
    expect(applySplices(SRC, [])).toEqual({ code: SRC, inverse: [] });
  });

  it('inverse restores the original byte for byte', () => {
    const open = SRC.indexOf('section');
    const text = SRC.indexOf('Hello');
    const { code, inverse } = applySplices(SRC, [
      { start: open, end: open + 7, text: 'motion.section' },
      { start: text, end: text + 5, text: '' },
      { start: SRC.length, end: SRC.length, text: '// tail\n' },
    ]);
    expect(applySplices(code, inverse).code).toBe(SRC);
  });
});

describe('validateSplices', () => {
  it('rejects overlapping ranges', () => {
    expect(() =>
      validateSplices(SRC, [
        { start: 0, end: 10, text: 'a' },
        { start: 9, end: 12, text: 'b' },
      ]),
    ).toThrow(SpliceError);
  });

  it('rejects two insertions at the same offset', () => {
    expect(() =>
      validateSplices(SRC, [
        { start: 4, end: 4, text: 'a' },
        { start: 4, end: 4, text: 'b' },
      ]),
    ).toThrow(SpliceError);
  });

  it('rejects out-of-bounds and inverted ranges', () => {
    expect(() => validateSplices(SRC, [{ start: 0, end: SRC.length + 1, text: '' }])).toThrow(
      SpliceError,
    );
    expect(() => validateSplices(SRC, [{ start: 5, end: 4, text: '' }])).toThrow(SpliceError);
    expect(() => validateSplices(SRC, [{ start: -1, end: 4, text: '' }])).toThrow(SpliceError);
  });

  it('allows adjacent ranges', () => {
    expect(() =>
      validateSplices(SRC, [
        { start: 0, end: 4, text: 'a' },
        { start: 4, end: 8, text: 'b' },
      ]),
    ).not.toThrow();
  });
});

describe('mapOffset', () => {
  it('shifts offsets after a splice and leaves earlier ones alone', () => {
    const open = SRC.indexOf('section');
    const splices = [{ start: open, end: open + 7, text: 'motion.section' }];
    const h1 = SRC.indexOf('<h1>');
    const { code } = applySplices(SRC, splices);
    expect(mapOffset(0, splices)).toBe(0);
    expect(mapOffset(h1, splices)).toBe(code.indexOf('<h1>'));
  });

  it('collapses offsets inside a replaced range to its start', () => {
    expect(mapOffset(5, [{ start: 2, end: 8, text: 'xy' }])).toBe(2);
  });
});

/** Random non-overlapping splices over a random string. */
const caseArb = fc
  .tuple(
    fc.string({ maxLength: 200 }),
    fc.array(fc.tuple(fc.nat(), fc.nat(), fc.string({ maxLength: 12 })), { maxLength: 8 }),
  )
  .map(([code, raw]) => {
    const splices: Splice[] = [];
    let floor = 0;
    for (const [gap, len, text] of raw) {
      // Leave at least one character between splices so no two share an insertion point.
      const start = floor + (gap % 7) + (splices.length > 0 ? 1 : 0);
      const end = start + (len % 5);
      if (end > code.length) break;
      splices.push({ start, end, text });
      floor = end;
    }
    return { code, splices };
  });

describe('properties', () => {
  it('an edit followed by its inverse gives back the original bytes', () => {
    fc.assert(
      fc.property(caseArb, ({ code, splices }) => {
        const { code: edited, inverse } = applySplices(code, splices);
        expect(applySplices(edited, inverse).code).toBe(code);
      }),
    );
  });

  it('text outside every splice is untouched', () => {
    fc.assert(
      fc.property(caseArb, ({ code, splices }) => {
        const { code: edited } = applySplices(code, splices);
        const first = splices[0];
        const last = splices[splices.length - 1];
        if (!first || !last) return;
        expect(edited.startsWith(code.slice(0, first.start))).toBe(true);
        expect(edited.endsWith(code.slice(last.end))).toBe(true);
      }),
    );
  });

  it('mapOffset finds where untouched text moved to', () => {
    fc.assert(
      fc.property(caseArb, fc.nat(), ({ code, splices }, pick) => {
        const last = splices[splices.length - 1];
        const tailStart = last ? last.end : 0;
        if (tailStart >= code.length) return;
        // Any offset strictly after the last splice keeps pointing at the same character.
        const offset = tailStart + (pick % (code.length - tailStart));
        if (last && offset === last.end && last.start === last.end) return;
        const { code: edited } = applySplices(code, splices);
        expect(edited[mapOffset(offset, splices)]).toBe(code[offset]);
      }),
    );
  });
});

describe('touching splices', () => {
  // Regression: removing two neighbouring props and writing new ones in their place made
  // an undo with two insertions at one offset, which validateSplices rightly refuses.
  it('undo works when deletions and an insertion touch', () => {
    const code = '<a x={1} y={2} z="k">';
    const splices: Splice[] = [
      { start: 2, end: 2, text: ' n={0}' },
      { start: 2, end: 8, text: '' },
      { start: 8, end: 14, text: '' },
    ];
    const { code: edited, inverse } = applySplices(code, splices);
    expect(edited).toBe('<a n={0} z="k">');
    expect(inverse).toHaveLength(1);
    expect(applySplices(edited, inverse).code).toBe(code);
  });

  it('still keeps separate edits separate', () => {
    const { inverse } = applySplices('abcdef', [
      { start: 0, end: 1, text: 'X' },
      { start: 3, end: 4, text: 'Y' },
    ]);
    expect(inverse).toHaveLength(2);
  });
});
