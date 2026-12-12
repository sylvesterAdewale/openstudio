import * as motion from "motion/react-client";

/** A Server Component, rendered twice by the page. */
export function Hero({ title }: { title: string }) {
  return (
    <section className="items-center gap-4 text-center flex flex-col">
      <motion.h1
        className="font-semibold tracking-tight text-2xl lg:text-5xl"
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
