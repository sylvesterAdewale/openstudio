import { Counter } from '@/components/Counter';
import { Hero } from '@/components/Hero';
import * as motion from 'motion/react-client';
import { Header } from '@/components/ui/header';
import { Pricing } from '@/components/ui/pricing';
import { Features } from '@/components/ui/features';
import { Faq } from '@/components/ui/faq';
import { Footer } from '@/components/ui/footer';

const features = [
  { title: 'Real code', body: 'Plain React, Tailwind and Motion.' },
  { title: 'Local first', body: 'Runs on your machine, on your repo.' },
  { title: 'Clean diffs', body: 'Only the edited node changes.' },
];

export default function Page() {
  return (
    <main className="flex flex-col px-6 lg:py-0 lg:gap-0 md:gap-2 py-0 gap-2">
      <header className="sticky top-0 z-40 w-full border-b border-zinc-200 bg-white/80 text-base backdrop-blur">
        <nav className="mx-auto flex h-16 max-w-6xl items-center gap-8 px-6" aria-label="Main">
          <a className="font-semibold tracking-tight" href="/">
            Acme
          </a>
          <div className="hidden flex-1 items-center gap-6 text-sm text-zinc-600 md:flex">
            <a className="hover:text-zinc-900" href="#">
              Features
            </a>
            <a className="hover:text-zinc-900" href="#">
              Pricing
            </a>
            <a className="hover:text-zinc-900" href="#">
              About
            </a>
          </div>
          <a
            className="ml-auto rounded-full bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700"
            href="#"
          >
            Get started
          </a>
        </nav>
      </header>
      <Features>
        <motion.article
          className="lg:p-4 lg:rounded-lg lg:bg-gray-50"
          whileHover={{
            y: -4,
            boxShadow: '0 12px 24px rgba(0, 0, 0, 0.12)',
            transition: { type: 'spring', duration: 0.3, bounce: 0 },
          }}
        >
          <h3>Real code</h3>
          <p>Plain React and Tailwind, in your repo.</p>
        </motion.article>
        <article className="lg:p-4 lg:rounded-lg lg:bg-gray-50">
          <h3>Real code</h3>
          <p>Plain React and Tailwind, in your repo.</p>
        </article>
        <article className="lg:p-4 lg:rounded-lg lg:bg-gray-50">
          <h3>Real code</h3>
          <p>Plain React and Tailwind, in your repo.</p>
        </article>
      </Features>
      <Faq className="lg:max-w-4xl">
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
      <section className="mx-auto flex w-full max-w-5xl flex-col items-center gap-4 rounded-3xl bg-zinc-900 px-6 py-16 text-center text-base text-white">
        <h2 className="text-3xl font-semibold tracking-tight">Ready to start?</h2>
        <p className="max-w-lg text-zinc-300">Set it up in a minute. No credit card needed.</p>
        <a
          className="mt-2 rounded-full bg-white px-6 py-3 font-medium text-zinc-900 hover:bg-zinc-200"
          href="#"
        >
          Get started
        </a>
      </section>
      <Footer>
        <a href="#">Privacy</a>
        <a href="#">Terms</a>
        <a href="#">Contact</a>
      </Footer>
    </main>
  );
}
