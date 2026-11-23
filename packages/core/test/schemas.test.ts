import { describe, expect, it } from 'vitest';
import {
  AnimationSchema,
  BUILT_IN_PRESETS,
  canCombineTriggers,
  ClientMessageSchema,
  EditOpSchema,
  type NodeRef,
} from '../src/index.js';

const ref: NodeRef = { fileId: 'a1b2c3', start: 120, jsxPath: [0, 2], contentHash: 'deadbeef' };

describe('AnimationSchema', () => {
  it('accepts the TSD example (In view, Fade up)', () => {
    const parsed = AnimationSchema.parse({
      trigger: 'inView',
      from: { opacity: 0, y: 24 },
      to: { opacity: 1, y: 0 },
      transition: { type: 'spring', duration: 0.6, bounce: 0.2 },
      viewport: { once: true, amount: 0.3 },
    });
    expect(parsed.trigger).toBe('inView');
  });

  it('accepts a cubic-bezier with overshoot', () => {
    const ok = AnimationSchema.safeParse({
      trigger: 'appear',
      to: { scale: 1 },
      transition: { type: 'tween', duration: 0.4, ease: [0.34, 1.56, 0.64, 1] },
    });
    expect(ok.success).toBe(true);
  });

  it('rejects bezier x outside 0..1, unknown keyframe keys and unknown triggers', () => {
    const base = { trigger: 'appear', to: { opacity: 1 } };
    expect(
      AnimationSchema.safeParse({
        ...base,
        transition: { type: 'tween', duration: 0.4, ease: [1.2, 0, 0.5, 1] },
      }).success,
    ).toBe(false);
    expect(
      AnimationSchema.safeParse({
        trigger: 'appear',
        to: { wobble: 3 },
        transition: { type: 'spring', duration: 0.6, bounce: 0.2 },
      }).success,
    ).toBe(false);
    expect(
      AnimationSchema.safeParse({
        ...base,
        trigger: 'drag',
        transition: { type: 'spring', duration: 0.6, bounce: 0.2 },
      }).success,
    ).toBe(false);
  });

  it('every built-in preset is a valid animation', () => {
    expect(BUILT_IN_PRESETS.map((p) => p.name)).toEqual([
      'Fade',
      'Fade up',
      'Slide in',
      'Pop',
      'Blur in',
      'Float loop',
      'Lift',
      'Push in',
      'Parallax',
    ]);
    for (const preset of BUILT_IN_PRESETS) {
      expect(AnimationSchema.safeParse(preset.animation).success, preset.id).toBe(true);
    }
  });
});

describe('canCombineTriggers', () => {
  it('follows the trigger-group merge rules', () => {
    expect(canCombineTriggers('appear', 'inView')).toBe(false); // one entrance at a time
    // A scroll effect lives on its own ScrollEffect wrapper, so it combines with anything.
    expect(canCombineTriggers('loop', 'scroll')).toBe(true);
    expect(canCombineTriggers('inView', 'scroll')).toBe(true);
    expect(canCombineTriggers('scroll', 'scroll')).toBe(false);
    expect(canCombineTriggers('inView', 'loop')).toBe(false); // needs a wrapper layer
    expect(canCombineTriggers('inView', 'hover')).toBe(true);
    expect(canCombineTriggers('loop', 'press')).toBe(true);
    expect(canCombineTriggers('hover', 'press')).toBe(true);
    expect(canCombineTriggers('hover', 'hover')).toBe(false);
  });
});

describe('EditOpSchema', () => {
  it('accepts one of each op kind', () => {
    const ops = [
      { kind: 'insert', parent: ref, index: 0, node: { tag: 'div', classes: ['flex', 'gap-4'] } },
      { kind: 'move', target: ref, parent: ref, index: 2 },
      { kind: 'remove', target: ref },
      { kind: 'duplicate', target: ref },
      { kind: 'setText', target: ref, text: 'Hello' },
      { kind: 'setClasses', target: ref, add: ['p-6'], remove: [], breakpoint: 'md' },
      { kind: 'setProp', target: ref, name: 'href', value: '/pricing' },
      { kind: 'setAnimation', target: ref, animation: null },
      { kind: 'wrap', targets: [ref], with: { tag: 'div', classes: ['flex'] } },
      { kind: 'createRoute', path: '/pricing', layout: true },
      { kind: 'extractComponent', target: ref, name: 'PricingCard' },
    ];
    for (const op of ops) {
      expect(EditOpSchema.safeParse(op).success, op.kind).toBe(true);
    }
  });

  it('rejects malformed ops', () => {
    expect(EditOpSchema.safeParse({ kind: 'remove' }).success).toBe(false);
    expect(EditOpSchema.safeParse({ kind: 'teleport', target: ref }).success).toBe(false);
    expect(
      EditOpSchema.safeParse({ kind: 'wrap', targets: [], with: { tag: 'div' } }).success,
    ).toBe(false);
    expect(
      EditOpSchema.safeParse({ kind: 'extractComponent', target: ref, name: 'pricing-card' })
        .success,
    ).toBe(false);
    expect(
      EditOpSchema.safeParse({
        kind: 'insert',
        parent: ref,
        index: 0,
        node: { tag: 'p', text: 'a', children: [] },
      }).success,
    ).toBe(false);
  });
});

describe('protocol', () => {
  it('parses an op message', () => {
    const msg = ClientMessageSchema.parse({
      type: 'op',
      id: '1',
      op: { kind: 'remove', target: ref },
    });
    expect(msg.type).toBe('op');
  });
});
