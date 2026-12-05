'use client';

import { motion } from "motion/react";

export function ShinyText() {
  return (
    <motion.span className="bg-[linear-gradient(110deg,#a1a1aa,45%,#fff,55%,#a1a1aa)] bg-[length:200%_100%] bg-clip-text text-transparent" initial={{ backgroundPosition: "200% 50%" }} animate={{ backgroundPosition: "-200% 50%" }} transition={{ type: "tween", duration: 3, ease: "linear", repeat: Infinity, repeatType: "loop" }}>
      Launch faster
    </motion.span>
  );
}
