import * as motion from "motion/react-client";

export default function Page() {
  return (
    <main>
      <motion.h1 initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.3 }} transition={{ type: "spring", duration: 0.6, bounce: 0.2 }}>Hello</motion.h1>
    </main>
  );
}
