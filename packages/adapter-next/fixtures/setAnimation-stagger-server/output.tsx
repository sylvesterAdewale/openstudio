import * as motion from "motion/react-client";

export default function Page() {
  return (
    <main>
      <motion.ul className="grid gap-4" initial="hidden" whileInView="visible" viewport={{ once: true, amount: 0.3 }} variants={{ visible: { transition: { staggerChildren: 0.1, staggerDirection: -1 } } }}>
        <motion.li variants={{ hidden: { opacity: 0, y: 24 }, visible: { opacity: 1, y: 0, transition: { type: "spring", duration: 0.6, bounce: 0.2 } } }}>One</motion.li>
        <motion.li variants={{ hidden: { opacity: 0, y: 24 }, visible: { opacity: 1, y: 0, transition: { type: "spring", duration: 0.6, bounce: 0.2 } } }}>Two</motion.li>
        <motion.li variants={{ hidden: { opacity: 0, y: 24 }, visible: { opacity: 1, y: 0, transition: { type: "spring", duration: 0.6, bounce: 0.2 } } }}>Three</motion.li>
      </motion.ul>
    </main>
  );
}
