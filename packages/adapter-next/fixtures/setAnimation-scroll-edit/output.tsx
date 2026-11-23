import { Hero } from '@/components/Hero';
import { ScrollEffect } from '@/components/openstudio/ScrollEffect';

export default function Page() {
  return (
    <main className="flex flex-col gap-16">
      <Hero title="Ship" />
      <ScrollEffect from={{ opacity: 0, y: 40 }} to={{ opacity: 1, y: -40 }} offset={['start end', 'end start']} range={[0, 1]}>
        <section className="grid gap-4">
          <h2>Features</h2>
        </section>
      </ScrollEffect>
    </main>
  );
}
