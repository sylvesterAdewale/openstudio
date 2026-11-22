import * as motion from "motion/react-client";

export default function AboutPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6">
      <section className="px-6 py-16">
        <h1 className="text-4xl font-semibold">About</h1>
        <motion.p
          animate={{ y: -8 }}
          transition={{
            type: 'tween',
            duration: 2,
            ease: [0.86, 0.03, 0.27, 0.98],
            repeat: Infinity,
            repeatType: 'mirror',
          }}
        >
          Text
        </motion.p>
        <button className="rounded-full bg-zinc-900 px-5 py-2 text-white" type="button">
          Button
        </button>
      </section>
      <div className="flex flex-col gap-4"></div>
    </main>
  );
}
