/**
 * The reduced-motion provider (task 2.23, decided 2026-11-23). Written once, the first
 * time a project gets an animation, and never edited. The root layout wraps `{children}`
 * in it; the switch in the Animate tab takes it out again.
 */
export const MOTION_PROVIDER_SOURCE = `// Reduced motion, added by OpenStudio. Visitors whose system asks for less motion get it:
// Motion then skips movement and keeps fades. Plain React and Motion; safe to commit, and
// OpenStudio never edits it.
'use client';

import { MotionConfig } from 'motion/react';
import type { ReactNode } from 'react';

export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
`;

/** The same file for a project in plain JavaScript, written by `openstudio init`. */
export const MOTION_PROVIDER_SOURCE_JS = MOTION_PROVIDER_SOURCE.replace(
  "import type { ReactNode } from 'react';\n",
  '',
).replace(': { children: ReactNode }', '');
