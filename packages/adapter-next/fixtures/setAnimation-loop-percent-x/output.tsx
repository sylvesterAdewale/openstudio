'use client';

import { motion } from "motion/react";

export function Track() {
  return (
    <motion.div className="flex w-max" initial={{ x: 0 }} animate={{ x: "-50%" }} transition={{ type: "tween", duration: 20, ease: "linear", repeat: Infinity, repeatType: "loop" }}>
      <span>A</span>
      <span>A</span>
    </motion.div>
  );
}
