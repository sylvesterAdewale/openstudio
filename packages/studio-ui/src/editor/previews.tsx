import { AnimatedList } from '@openstudio/ui/components/animated-list';
import { BlurText } from '@openstudio/ui/components/blur-text';
import { BounceCards } from '@openstudio/ui/components/bounce-cards';
import { FadeIn } from '@openstudio/ui/components/fade-in';
import { FloatingBadge } from '@openstudio/ui/components/floating-badge';
import { HoverCard } from '@openstudio/ui/components/hover-card';
import { Marquee } from '@openstudio/ui/components/marquee';
import { ParallaxImage } from '@openstudio/ui/components/parallax-image';
import { PressButton } from '@openstudio/ui/components/press-button';
import { ScrollRevealText } from '@openstudio/ui/components/scroll-reveal-text';
import { ScrollStack } from '@openstudio/ui/components/scroll-stack';
import { ShinyText } from '@openstudio/ui/components/shiny-text';
import { StaggerGrid } from '@openstudio/ui/components/stagger-grid';
import { TextReveal } from '@openstudio/ui/components/text-reveal';
import { TypewriterText } from '@openstudio/ui/components/typewriter-text';
import { AuroraBackground } from '@openstudio/ui/components/aurora-background';
import { BorderBeam } from '@openstudio/ui/components/border-beam';
import { PulseDot } from '@openstudio/ui/components/pulse-dot';
import { RippleRings } from '@openstudio/ui/components/ripple-rings';
import { ShimmerSkeleton } from '@openstudio/ui/components/shimmer-skeleton';
import { Spinner } from '@openstudio/ui/components/spinner';
import { ThinkingDots } from '@openstudio/ui/components/thinking-dots';
import { BentoGrid } from '@openstudio/ui/components/bento-grid';
import { ImageReveal } from '@openstudio/ui/components/image-reveal';
import { LogoCloud } from '@openstudio/ui/components/logo-cloud';
import { OrbitIcons } from '@openstudio/ui/components/orbit-icons';
import { SheenButton } from '@openstudio/ui/components/sheen-button';
import { ZoomImageCard } from '@openstudio/ui/components/zoom-image-card';
import type { NewNode } from '@openstudio/core';
import { BLOCKS } from '@openstudio/ui';
import { createElement, type ReactNode } from 'react';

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
  'scroll-stack': () => (
    <ScrollStack className="w-full !gap-3 !pb-0">
      <div className="h-10 rounded-lg bg-zinc-800" />
      <div className="h-10 rounded-lg bg-zinc-700" />
    </ScrollStack>
  ),
  marquee: () => (
    <Marquee duration={8} className="w-full">
      {['Northwind', 'Lumen', 'Fieldstone', 'Arcadia'].map((name) => (
        <span key={name} className={`${heading} text-zinc-500`}>
          {name}
        </span>
      ))}
    </Marquee>
  ),
  'hover-card': () => (
    <HoverCard className="w-3/4 rounded-xl bg-zinc-800 p-4 text-zinc-100">
      <div className="text-[18px] font-semibold">Card title</div>
      <div className="text-[14px] text-zinc-400">Lifts on hover</div>
    </HoverCard>
  ),
  'bounce-cards': () => (
    <BounceCards spread={70} className="w-full scale-50">
      <div className="h-full bg-gradient-to-br from-rose-200 to-rose-400" />
      <div className="h-full bg-gradient-to-br from-sky-200 to-sky-400" />
      <div className="h-full bg-gradient-to-br from-amber-200 to-amber-400" />
    </BounceCards>
  ),
  'press-button': () => (
    <PressButton className="rounded-full bg-zinc-100 px-6 py-3 text-[18px] font-medium text-zinc-900" />
  ),
  'floating-badge': () => (
    <FloatingBadge className="inline-flex rounded-full bg-zinc-100 px-4 py-1.5 text-[18px] font-medium text-zinc-900" />
  ),
  'parallax-image': () => <ParallaxImage className="h-36 w-full rounded-lg" />,
  'border-beam': () => (
    <BorderBeam className="w-3/4">
      <div className="text-[18px] font-semibold text-zinc-900">Card title</div>
    </BorderBeam>
  ),
  'aurora-background': () => (
    <AuroraBackground duration={4} className="h-36 w-full rounded-lg bg-zinc-950" />
  ),
  'ripple-rings': () => <RippleRings className="size-36" />,
  spinner: () => <Spinner className="size-12 border-4 border-zinc-700 border-t-zinc-100" />,
  'thinking-dots': () => <ThinkingDots className="scale-150 text-zinc-300" />,
  'shimmer-skeleton': () => (
    <ShimmerSkeleton className="w-full [&>div]:bg-zinc-800 [&>div>div]:via-white/20" />
  ),
  'pulse-dot': () => <PulseDot className="scale-[2.5]" />,
  'bento-grid': () => (
    <BentoGrid className="!auto-rows-[3rem] !grid-cols-3 !gap-2">
      <div className="h-full rounded-md bg-zinc-700" />
      <div className="h-full rounded-md bg-zinc-800" />
      <div className="h-full rounded-md bg-zinc-800" />
    </BentoGrid>
  ),
  'logo-cloud': () => (
    <LogoCloud className="!gap-x-6">
      {['Northwind', 'Lumen', 'Arcadia', 'Kestrel'].map((name) => (
        <span key={name} className="text-[18px] font-semibold text-zinc-100">
          {name}
        </span>
      ))}
    </LogoCloud>
  ),
  'zoom-image-card': () => (
    <ZoomImageCard className="w-1/2 rounded-lg bg-zinc-800">
      <div className="text-[14px] text-zinc-100">Card title</div>
    </ZoomImageCard>
  ),
  'sheen-button': () => (
    <SheenButton
      pause={0.6}
      className="rounded-full bg-zinc-100 px-6 py-3 text-[18px] font-medium text-zinc-900"
    />
  ),
  'image-reveal': () => <ImageReveal className="h-36 w-full rounded-lg" />,
  'orbit-icons': () => (
    <OrbitIcons radius={56} duration={8} className="size-36">
      {['UI', 'JS', 'AI', 'DB'].map((label) => (
        <span
          key={label}
          className="flex size-8 items-center justify-center rounded-full bg-zinc-100 text-[11px] font-semibold text-zinc-900"
        >
          {label}
        </span>
      ))}
    </OrbitIcons>
  ),
  // Blocks are light: each is drawn on a white page, from the markup it inserts.
  ...Object.fromEntries(BLOCKS.map((b) => [b.id, () => <Page>{draw(compact(b.node))}</Page>])),
};

/** The block without its tall page padding, so its content fits in a thumbnail. */
const compact = (node: NewNode): NewNode => ({
  ...node,
  classes: node.classes?.map((c) => (/^py-(16|24)$/.test(c) ? 'py-6' : c)),
});

/** Draws the markup a block inserts. */
function draw(node: NewNode, key?: number): ReactNode {
  return createElement(
    node.tag,
    { ...node.props, className: node.classes?.join(' '), key },
    node.text ?? node.children?.map((child, i) => draw(child, i)),
  );
}

/** A white page behind a light block, inside its dark card. */
function Page({ children }: { children: ReactNode }) {
  return (
    // Smaller than life, so a page-wide block shows more than its first line.
    <div
      className="w-full self-start overflow-hidden rounded-lg bg-white text-zinc-900"
      style={{ zoom: 0.6 }}
    >
      {children}
    </div>
  );
}
