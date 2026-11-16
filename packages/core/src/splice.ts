/**
 * The splice writer's pure half: every edit is a list of `{ start, end, text }` changes
 * against one version of a file. Hashing, re-parsing and the atomic write live in the
 * engine; this module only guarantees the text maths.
 */

/** Replace `code.slice(start, end)` with `text`. `start === end` is an insertion. */
export type Splice = { start: number; end: number; text: string };

export class SpliceError extends Error {
  override name = 'SpliceError';
}

/**
 * Returns the splices sorted by `start` ascending, or throws if any is out of bounds or
 * two of them touch the same characters. Two insertions at the same offset are refused
 * too: their order would be ambiguous.
 */
export function validateSplices(code: string, splices: readonly Splice[]): Splice[] {
  const sorted = [...splices].sort((a, b) => a.start - b.start || a.end - b.end);
  let previous: Splice | undefined;
  for (const s of sorted) {
    if (!Number.isInteger(s.start) || !Number.isInteger(s.end)) {
      throw new SpliceError(`Splice offsets must be integers: ${s.start}..${s.end}`);
    }
    if (s.start < 0 || s.end < s.start || s.end > code.length) {
      throw new SpliceError(
        `Splice ${s.start}..${s.end} is out of bounds for a file of ${code.length} characters`,
      );
    }
    if (previous) {
      const overlaps = s.start < previous.end;
      const sameInsertionPoint =
        s.start === previous.start && s.start === s.end && previous.start === previous.end;
      if (overlaps || sameInsertionPoint) {
        throw new SpliceError(
          `Splices overlap: ${previous.start}..${previous.end} and ${s.start}..${s.end}`,
        );
      }
    }
    previous = s;
  }
  return sorted;
}

export type SpliceResult = {
  code: string;
  /** Applying these to `code` restores the original text byte for byte (undo). */
  inverse: Splice[];
};

/**
 * Joins splices that touch (one ends exactly where the next begins) into one. The result
 * is the same text, but its inverse is a single splice: without this, two neighbouring
 * deletions would undo as two insertions at the same offset, whose order is ambiguous.
 */
function coalesce(sorted: Splice[]): Splice[] {
  const out: Splice[] = [];
  for (const s of sorted) {
    const last = out.at(-1);
    if (last && last.end === s.start) {
      out[out.length - 1] = { start: last.start, end: s.end, text: last.text + s.text };
    } else {
      out.push(s);
    }
  }
  return out;
}

export function applySplices(code: string, splices: readonly Splice[]): SpliceResult {
  const sorted = coalesce(validateSplices(code, splices));

  let out = '';
  let cursor = 0;
  // How far offsets in the new text have drifted from the original so far.
  let shift = 0;
  const inverse: Splice[] = [];

  for (const s of sorted) {
    out += code.slice(cursor, s.start) + s.text;
    const newStart = s.start + shift;
    inverse.push({
      start: newStart,
      end: newStart + s.text.length,
      text: code.slice(s.start, s.end),
    });
    shift += s.text.length - (s.end - s.start);
    cursor = s.end;
  }
  out += code.slice(cursor);

  return { code: out, inverse };
}

/**
 * Where an offset in the original text lands after the splices. Offsets inside a replaced
 * range collapse to the start of the replacement. Used to re-map `NodeRef.start` values
 * (and so `data-os` IDs) after an edit.
 */
export function mapOffset(offset: number, splices: readonly Splice[]): number {
  let shift = 0;
  for (const s of [...splices].sort((a, b) => a.start - b.start)) {
    if (offset < s.start) break;
    if (offset < s.end) return s.start + shift;
    // An insertion exactly at `offset` pushes the node right; a replacement ending
    // exactly at `offset` does too.
    shift += s.text.length - (s.end - s.start);
  }
  return offset + shift;
}
