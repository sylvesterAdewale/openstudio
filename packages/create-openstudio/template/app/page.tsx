export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center gap-16 px-6 py-24">
      <section className="flex flex-col items-start gap-6">
        <h1 className="text-5xl font-semibold tracking-tight text-balance md:text-7xl">
          Your new site starts here
        </h1>
        <p className="max-w-xl text-lg text-neutral-600">
          Run the studio, select anything on this page and make it yours. Every change is saved to
          your own code.
        </p>
        <code className="rounded-lg bg-neutral-950 px-4 py-3 font-mono text-sm text-white">
          npx openstudio dev
        </code>
      </section>
      <section className="grid gap-8 border-t border-neutral-200 pt-10 md:grid-cols-3">
        <div className="flex flex-col gap-2">
          <h2 className="font-medium">Edit</h2>
          <p className="text-neutral-600">Double-click any text on the canvas to change it.</p>
        </div>
        <div className="flex flex-col gap-2">
          <h2 className="font-medium">Animate</h2>
          <p className="text-neutral-600">Select an element and open the Animate tab.</p>
        </div>
        <div className="flex flex-col gap-2">
          <h2 className="font-medium">Commit</h2>
          <p className="text-neutral-600">Review your changes and commit them from the top bar.</p>
        </div>
      </section>
    </main>
  );
}
