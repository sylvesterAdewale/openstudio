import * as motion from "motion/react-client";

const x = <motion.i />;

export default function Page() {
  return (
    <main>
      <motion.button type="button" whileTap={{ scale: 0.967, transition: { type: "tween", duration: 0.333, delay: 0.05, ease: [0.34, 1.56, 0.64, 1] } }}>Go</motion.button>
    </main>
  );
}
