import * as motion from "motion/react-client";

export default function Page() {
  return (
    <main>
      <motion.h1 className="text-5xl font-semibold" initial={{ opacity: 0, filter: "blur(12px)" }} whileInView={{ opacity: 1, filter: "blur(0px)", transitionEnd: { filter: "none" } }} viewport={{ once: true, amount: 0.3 }} transition={{ type: "tween", duration: 0.6, ease: "easeOut" }}>Ship polished pages</motion.h1>
    </main>
  );
}
