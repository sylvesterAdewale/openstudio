import { Hero } from '@/components/Hero';

export default function Page() {
  return (
    <main className="flex flex-col gap-16">
      <Hero title="Ship" />
      <section className="grid gap-4">
        <h2>Features</h2>
      </section>
    </main>
  );
}
