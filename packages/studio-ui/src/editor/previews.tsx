import { TextReveal } from '@openstudio/ui/components/text-reveal';
import type { ReactNode } from 'react';

/** How each component is shown in its card: its defaults, on a dark ground. */
export const PREVIEWS: Record<string, () => ReactNode> = {
  'text-reveal': () => (
    <TextReveal
      text="Build something people love"
      className="text-[22px] font-semibold text-zinc-100"
    />
  ),
};
