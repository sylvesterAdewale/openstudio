import { AnimatedList } from '@/components/ui/animated-list';
import { AuroraBackground } from '@/components/ui/aurora-background';
import { BentoGrid } from '@/components/ui/bento-grid';
import { BlurText } from '@/components/ui/blur-text';
import { BorderBeam } from '@/components/ui/border-beam';
import { BounceCards } from '@/components/ui/bounce-cards';
import { FadeIn } from '@/components/ui/fade-in';
import { FloatingBadge } from '@/components/ui/floating-badge';
import { HoverCard } from '@/components/ui/hover-card';
import { ImageReveal } from '@/components/ui/image-reveal';
import { LogoCloud } from '@/components/ui/logo-cloud';
import { Marquee } from '@/components/ui/marquee';
import { OrbitIcons } from '@/components/ui/orbit-icons';
import { ParallaxImage } from '@/components/ui/parallax-image';
import { PressButton } from '@/components/ui/press-button';
import { PulseDot } from '@/components/ui/pulse-dot';
import { RippleRings } from '@/components/ui/ripple-rings';
import { ScrollRevealText } from '@/components/ui/scroll-reveal-text';
import { ScrollStack } from '@/components/ui/scroll-stack';
import { SheenButton } from '@/components/ui/sheen-button';
import { ShimmerSkeleton } from '@/components/ui/shimmer-skeleton';
import { ShinyText } from '@/components/ui/shiny-text';
import { Spinner } from '@/components/ui/spinner';
import { StaggerGrid } from '@/components/ui/stagger-grid';
import { TextReveal } from '@/components/ui/text-reveal';
import { ThinkingDots } from '@/components/ui/thinking-dots';
import { TypewriterText } from '@/components/ui/typewriter-text';
import { ZoomImageCard } from '@/components/ui/zoom-image-card';
import type { ReactNode } from 'react';
import { Demo } from './demo';

const tile = 'rounded-xl border border-zinc-200 bg-zinc-50 p-6 text-sm text-zinc-600';
const logos = ['Northwind', 'Lumen', 'Fieldstone', 'Arcadia', 'Kestrel', 'Halcyon'];

/** The 28 components of the OpenStudio UI library, live, with their defaults. */
export default function FeaturesPage() {
  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-16 px-6 py-16">
      <header className="flex flex-col gap-3">
        <p className="text-sm font-medium text-zinc-500">OpenStudio UI library</p>
        <h1 className="text-4xl font-semibold tracking-tight">Every motion, live</h1>
        <p className="max-w-2xl text-zinc-600">
          All 28 components with their defaults. Scroll to play the entrances, hover and press the
          cards and buttons, and use Replay to play one again. Select any of them in OpenStudio to
          edit its props.
        </p>
      </header>

      <Group title="Text">
        <Demo name="Text reveal" note="Words rise and fade in one after another.">
          <TextReveal />
        </Demo>
        <Demo name="Blur text" note="Words come into focus one after another.">
          <BlurText />
        </Demo>
        <Demo name="Shiny text" note="A sheen of light passes across the text.">
          <ShinyText />
        </Demo>
        <Demo name="Typewriter text" note="Letters appear one at a time, with a cursor.">
          <TypewriterText />
        </Demo>
        <Demo
          name="Scroll reveal text"
          note="Words light up as they pass the middle of the screen."
          wide
        >
          <ScrollRevealText />
        </Demo>
      </Group>

      <Group title="Sections">
        <Demo name="Fade in" note="Wraps anything and fades it in as it comes into view.">
          <FadeIn>
            <p className="text-lg">Anything inside fades in.</p>
          </FadeIn>
        </Demo>
        <Demo name="Animated list" note="Items slide in one after another.">
          <AnimatedList className="flex w-full flex-col gap-2">
            <span className={tile}>First item</span>
            <span className={tile}>Second item</span>
            <span className={tile}>Third item</span>
          </AnimatedList>
        </Demo>
        <Demo name="Stagger grid" note="Items rise into place one after another." wide>
          <StaggerGrid className="w-full">
            <div className={tile}>One</div>
            <div className={tile}>Two</div>
            <div className={tile}>Three</div>
          </StaggerGrid>
        </Demo>
        <Demo name="Bento grid" note="Tiles of mixed sizes rise in, and lift on hover." wide>
          <BentoGrid>
            {['Main', 'Two', 'Three', 'Four', 'Five'].map((label) => (
              <div key={label} className={`${tile} h-full`}>
                {label}
              </div>
            ))}
          </BentoGrid>
        </Demo>
        <Demo name="Logo cloud" note="Logos fade in and rest dim; hover one to brighten it." wide>
          <LogoCloud>
            {logos.map((name) => (
              <span key={name} className="text-2xl font-semibold">
                {name}
              </span>
            ))}
          </LogoCloud>
        </Demo>
        <Demo name="Marquee" note="An endless row that glides sideways." wide>
          <Marquee className="w-full">
            {logos.map((name) => (
              <span key={name} className="text-2xl font-semibold text-zinc-400">
                {name}
              </span>
            ))}
          </Marquee>
        </Demo>
        <Demo name="Scroll stack" note="Scroll inside this card: cards pin and stack." wide tall>
          <ScrollStack className="w-full">
            {['One', 'Two', 'Three'].map((label) => (
              <div key={label} className={`${tile} h-56 bg-white shadow-sm`}>
                {label}
              </div>
            ))}
          </ScrollStack>
        </Demo>
      </Group>

      <Group title="Cards">
        <Demo name="Hover card" note="Lifts towards the pointer, with a soft shadow.">
          <HoverCard>
            <h3 className="text-lg font-semibold">Card title</h3>
            <p className="text-zinc-600">Hover me.</p>
          </HoverCard>
        </Demo>
        <Demo name="Border beam" note="A beam of light runs around the border.">
          <BorderBeam>
            <h3 className="text-lg font-semibold">Card title</h3>
            <p className="text-zinc-600">Watch the edge.</p>
          </BorderBeam>
        </Demo>
        <Demo name="Zoom image card" note="The picture zooms in gently on hover.">
          <ZoomImageCard>
            <h3 className="text-lg font-semibold">Card title</h3>
            <p className="text-zinc-600">Hover the picture.</p>
          </ZoomImageCard>
        </Demo>
        <Demo name="Bounce cards" note="Spring out into a fan; each lifts on hover.">
          <BounceCards spread={90}>
            <div className="h-full bg-gradient-to-br from-rose-200 to-rose-400" />
            <div className="h-full bg-gradient-to-br from-sky-200 to-sky-400" />
            <div className="h-full bg-gradient-to-br from-amber-200 to-amber-400" />
          </BounceCards>
        </Demo>
      </Group>

      <Group title="Buttons">
        <Demo name="Press button" note="Grows under the pointer, pushes in when pressed.">
          <PressButton />
        </Demo>
        <Demo name="Sheen button" note="A streak of light sweeps across it now and then.">
          <SheenButton />
        </Demo>
        <Demo name="Floating badge" note="Drifts gently up and down.">
          <FloatingBadge />
        </Demo>
      </Group>

      <Group title="Media">
        <Demo name="Parallax image" note="Moves against the page scroll." wide>
          <ParallaxImage />
        </Demo>
        <Demo name="Image reveal" note="Settles out of a zoom and blur as it comes into view." wide>
          <ImageReveal />
        </Demo>
        <Demo name="Orbit icons" note="Icons circle a centre and stay upright.">
          <OrbitIcons>
            {['UI', 'JS', 'AI', 'DB'].map((label) => (
              <span
                key={label}
                className="flex size-12 items-center justify-center rounded-full bg-white text-sm font-semibold shadow-md"
              >
                {label}
              </span>
            ))}
          </OrbitIcons>
        </Demo>
      </Group>

      <Group title="Backgrounds">
        <Demo name="Aurora background" note="Soft colour drifts behind what is inside." wide>
          <AuroraBackground>
            <h2 className="text-4xl font-semibold text-white">Hello there</h2>
          </AuroraBackground>
        </Demo>
        <Demo name="Ripple rings" note="Rings spread out from the middle.">
          <RippleRings />
        </Demo>
      </Group>

      <Group title="Loaders">
        <Demo name="Spinner" note="A ring that turns while something loads.">
          <Spinner />
        </Demo>
        <Demo name="Thinking dots" note="Three dots hop one after another.">
          <ThinkingDots />
        </Demo>
        <Demo name="Shimmer skeleton" note="A sheen sweeps across placeholder lines.">
          <ShimmerSkeleton />
        </Demo>
        <Demo name="Pulse dot" note="A status dot with a ring that grows and fades.">
          <PulseDot />
        </Demo>
      </Group>
      <section className="px-6 py-16" />
    </main>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-xs font-semibold tracking-widest text-zinc-400 uppercase">{title}</h2>
      <div className="grid gap-4 md:grid-cols-2">{children}</div>
    </section>
  );
}
