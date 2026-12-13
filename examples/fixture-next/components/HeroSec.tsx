export function HeroSec() {
  return (
    <section className="mx-auto flex max-w-3xl flex-col items-center gap-6 px-6 py-24 text-center text-base">
      <p className="rounded-full border border-zinc-200 px-3 py-1 text-sm text-zinc-600">
        Now in public alpha
      </p>
      <h1 className="text-5xl font-semibold tracking-tight text-balance">
        Build pages people remember
      </h1>
      <p className="max-w-xl text-lg text-pretty text-zinc-600">
        Design and animate on your real app. Every change is plain code in your repo.
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <a
          className="rounded-full bg-zinc-900 px-6 py-3 font-medium text-white hover:bg-zinc-700"
          href="#"
        >
          Get started
        </a>
        <a
          className="rounded-full border border-zinc-200 px-6 py-3 font-medium hover:bg-zinc-50"
          href="#"
        >
          Learn more
        </a>
      </div>
    </section>
  );
}
