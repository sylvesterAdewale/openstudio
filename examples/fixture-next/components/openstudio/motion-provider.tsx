// Reduced motion, added by OpenStudio. Visitors whose system asks for less motion get it:
// Motion then skips movement and keeps fades. Plain React and Motion; safe to commit, and
// OpenStudio never edits it.
'use client';

import { MotionConfig } from 'motion/react';
import type { ReactNode } from 'react';

export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
