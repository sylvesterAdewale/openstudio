import { AnimatedList } from '@openstudio/ui/components/animated-list';
import { BlurText } from '@openstudio/ui/components/blur-text';
import { FadeIn } from '@openstudio/ui/components/fade-in';
import { ScrollRevealText } from '@openstudio/ui/components/scroll-reveal-text';
import { ShinyText } from '@openstudio/ui/components/shiny-text';
import { StaggerGrid } from '@openstudio/ui/components/stagger-grid';
import { TextReveal } from '@openstudio/ui/components/text-reveal';
import { TypewriterText } from '@openstudio/ui/components/typewriter-text';
import type { ReactNode } from 'react';

const heading = 'text-[22px] font-semibold text-zinc-100';
const tile = 'h-12 rounded-md bg-zinc-800';

/** How each component is shown in its card: its defaults, on a dark ground. */
export const PREVIEWS: Record<string, () => ReactNode> = {
  'text-reveal': () => <TextReveal text="Build something people love" className={heading} />,
  'blur-text': () => <BlurText text="Sharper with every word" className={heading} />,
  'shiny-text': () => <ShinyText text="Now in public alpha" className={heading} />,
  'typewriter-text': () => <TypewriterText text="Hello, world." className={heading} />,
  'scroll-reveal-text': () => (
    <ScrollRevealText text="Every word lights up as you read" className={heading} />
  ),
  'fade-in': () => (
    <FadeIn className="w-full">
      <div className="h-16 rounded-lg bg-zinc-800" />
    </FadeIn>
  ),
  'stagger-grid': () => (
    <StaggerGrid columns="3" className="w-full grid-cols-3">
      <div className={tile} />
      <div className={tile} />
      <div className={tile} />
    </StaggerGrid>
  ),
  'animated-list': () => (
    <AnimatedList className="flex w-full flex-col gap-2">
      <div className="h-5 rounded bg-zinc-800" />
      <div className="h-5 rounded bg-zinc-800" />
      <div className="h-5 rounded bg-zinc-800" />
    </AnimatedList>
  ),
};
