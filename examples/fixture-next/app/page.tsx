import { Counter } from '@/components/Counter';
import { Hero } from '@/components/Hero';
import * as motion from 'motion/react-client';
import { Navbar } from '@/components/ui/navbar';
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
    <main className="flex flex-col gap-16 px-6 py-24 lg:py-0 lg:gap-0">
      <Navbar className="">
        <a href="#">Features</a>
        <a href="#">Pricing</a>
        <a href="#">About</a>
      </Navbar>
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
      <Footer>
        <a href="#">Privacy</a>
        <a href="#">Terms</a>
        <a href="#">Contact</a>
      </Footer>
    </main>
  );
}
