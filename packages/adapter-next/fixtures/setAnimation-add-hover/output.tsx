import * as motion from "motion/react-client";

export default function Page() {
  return (
    <main>
      <motion.section className="py-24" initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.3 }} whileHover={{ scale: 1.04, transition: { type: "spring", duration: 0.3, bounce: 0 } }} transition={{ type: "spring", duration: 0.6, bounce: 0.2 }}>
        <h1>Hello</h1>
      </motion.section>
    </main>
  );
}
