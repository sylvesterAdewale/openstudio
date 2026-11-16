import * as motion from "motion/react-client";

const x = <motion.i />;

export default function Page() {
  return (
    <main>
      <motion.section
        id="hero"
        className="py-24"
        animate={{ opacity: 1 }}
        transition={{ type: "spring", duration: 0.6, bounce: 0.2 }}
      >
        <h1>Hello</h1>
      </motion.section>
    </main>
  );
}
