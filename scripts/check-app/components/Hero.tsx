/** A Server Component, rendered twice by the page. */
export function Hero({ title }: { title: string }) {
  return (
    <section className="flex flex-col items-center gap-4 text-center">
      <h1 className="text-5xl font-semibold tracking-tight">{title}</h1>
      <p className="max-w-xl text-zinc-500">Design and animate on the real app.</p>
    </section>
  );
}
