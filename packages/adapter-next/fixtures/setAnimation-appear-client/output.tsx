"use client";

import { useState } from "react";
import { motion } from "motion/react";

export default function Page() {
  return (
    <main>
      <motion.h1 initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ type: "tween", duration: 0.5, ease: "easeOut" }}>Hello</motion.h1>
    </main>
  );
}
