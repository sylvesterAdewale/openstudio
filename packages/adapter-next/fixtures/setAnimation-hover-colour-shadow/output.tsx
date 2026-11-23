'use client';

import { motion } from "motion/react";

export function Card() {
  return (
    <motion.a href="/pricing" className="rounded-2xl bg-white p-6" whileHover={{ y: -2, backgroundColor: "#f4f4f5", boxShadow: "0 12px 24px rgba(0, 0, 0, 0.12)", transition: { type: "tween", duration: 0.2, ease: "easeOut" } }}>
      Pricing
    </motion.a>
  );
}
