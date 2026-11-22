import * as motion from "motion/react-client";

/** A Server Component, rendered twice by the page. */
export function Hero({ title }: { title: string }) {
  return (
    <section className="flex flex-col items-center gap-4 text-center">
      <motion.h1
        className="text-5xl font-semibold tracking-tight"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', duration: 0.58, bounce: 0.2 }}
      >
        {title}
      </motion.h1>
      <p className="max-w-xl text-zinc-500">Design and animate on the real app.</p>
    </section>
  );
}
