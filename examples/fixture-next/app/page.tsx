import { Counter } from '@/components/Counter';
import { Hero } from '@/components/Hero';

const features = [
  { title: 'Real code', body: 'Plain React, Tailwind and Motion.' },
  { title: 'Local first', body: 'Runs on your machine, on your repo.' },
  { title: 'Clean diffs', body: 'Only the edited node changes.' },
];

export default function Page() {
  return (
    <main className="flex flex-col gap-16 px-6 py-24">
      <section className="grid gap-4 md:grid-cols-3">
        {features.map((feature) => (
          <article key={feature.title} className="rounded-2xl bg-zinc-50 p-6">
            <p className="text-sm text-zinc-500">{feature.body}</p>
            <h3 className="font-semibold">{feature.title}</h3>
          </article>
        ))}
      </section>
      <Hero title="Ship polished pages" />
      <Counter />
      <Hero title="Same component, used twice" />
      <div className="flex flex-col gap-4" />
    </main>
  );
}
