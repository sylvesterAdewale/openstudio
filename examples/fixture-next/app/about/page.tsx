import * as motion from "motion/react-client";
import { BlurText } from "@/components/ui/blur-text";
import { BounceCards } from "@/components/ui/bounce-cards";
import { Counter } from "@/components/Counter";
import { Cta } from "@/components/ui/cta";
import { Faq } from "@/components/ui/faq";
import { Navbar } from "@/components/ui/navbar";
import { Testimonial } from "@/components/ui/testimonial";
import { HeroSec } from "@/components/HeroSec";

export default function AboutPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 lg:p-0 lg:justify-start lg:gap-2">
      <Navbar>
        <a href="#">Features</a>
        <a href="#">Pricing</a>
        <a href="#">About</a>
      </Navbar>
      <HeroSec />
      <section className="px-6 py-16 lg:block lg:w-full lg:h-fit lg:max-w-2xl lg:text-sm lg:font-semibold lg:bg-[#000] lg:rounded-lg">
        <BlurText
          text="Get started with Openstudio"
          className="lg:text-[#fbfbfb] lg:text-center lg:text-3xl"
        />
      </section>
      <Testimonial />
      <Faq>
        <details>
          <summary>Is it free?</summary>
          <p>Yes, to start. Pay when you need more.</p>
        </details>
        <details>
          <summary>Can I cancel?</summary>
          <p>Any time, from your settings.</p>
        </details>
        <details>
          <summary>Do I own my code?</summary>
          <p>Every line, in your own repo.</p>
        </details>
      </Faq>
    </main>
  );
}
