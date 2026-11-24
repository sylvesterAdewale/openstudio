import { type Animation } from '@openstudio/core';
import { describe, expect, it } from 'vitest';
import { findByPath, motionProps, parseSource, readAnimations } from '../src/index.js';

/**
 * An effect that ends at a zero blur cleans up with Motion's transitionEnd, so the element
 * looks exactly as it does without the effect (found by the screenshot tests, 2026-11-24).
 */
const blurIn: Animation = {
  trigger: 'appear',
  from: { opacity: 0, filter: 'blur(12px)' },
  to: { opacity: 1, filter: 'blur(0px)' },
  transition: { type: 'tween', duration: 0.6, ease: 'easeOut' },
};
const read = (props: string) => {
  const tree = parseSource(
    'app/page.tsx',
    `'use client';\nimport { motion } from 'motion/react';\nexport default function Page() {\n  return <motion.h1 ${props}>Hi</motion.h1>;\n}\n`,
  );
  return readAnimations(tree, findByPath(tree, [0, 0])!);
};

describe('cleaning up a zero blur', () => {
  it('an entrance ending at blur(0px) removes the filter when it finishes', () => {
    const animate = motionProps([blurIn]).find(([name]) => name === 'animate')![1];
    expect(animate).toBe('{ opacity: 1, filter: "blur(0px)", transitionEnd: { filter: "none" } }');
  });

  it('a loop never ends, so it gets no clean-up', () => {
    const loop: Animation = {
      trigger: 'loop',
      to: { filter: 'blur(0px)' },
      transition: { type: 'tween', duration: 2, ease: 'easeInOut' },
      loop: { repeatType: 'mirror' },
    };
    expect(motionProps([loop]).find(([name]) => name === 'animate')![1]).not.toContain(
      'transitionEnd',
    );
  });

  it('stagger children clean up too', () => {
    const variants = motionProps([], {
      client: true,
      staggerChild: { ...blurIn, stagger: { each: 0.1 } },
    }).find(([name]) => name === 'variants')![1];
    expect(variants).toContain('transitionEnd: { filter: "none" }');
  });

  it('reads the clean-up back as part of the effect', () => {
    expect(
      read(
        `initial={{ opacity: 0, filter: 'blur(12px)' }} animate={{ opacity: 1, filter: 'blur(0px)', transitionEnd: { filter: 'none' } }} transition={{ type: 'tween', duration: 0.6, ease: 'easeOut' }}`,
      ),
    ).toEqual({ effects: [blurIn], custom: false });
  });

  it('any other transitionEnd is hand-written code, shown read-only', () => {
    expect(
      read(
        `initial={{ opacity: 0 }} animate={{ opacity: 1, transitionEnd: { display: 'none' } }} transition={{ type: 'tween', duration: 0.6, ease: 'easeOut' }}`,
      ).custom,
    ).toBe(true);
  });
});
