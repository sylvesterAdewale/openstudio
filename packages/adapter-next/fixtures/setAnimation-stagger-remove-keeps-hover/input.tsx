'use client';

import { motion, stagger } from 'motion/react';

export function List() {
  return (
    <motion.ul initial="hidden" animate="visible" variants={{ visible: { transition: { delayChildren: stagger(0.1) } } }}>
      <motion.li variants={{ hidden: { opacity: 0 }, visible: { opacity: 1, transition: { type: 'tween', duration: 0.5, ease: 'easeOut' } } }} whileHover={{ scale: 1.05 }}>A</motion.li>
      <motion.li variants={{ hidden: { opacity: 0 }, visible: { opacity: 1, transition: { type: 'tween', duration: 0.5, ease: 'easeOut' } } }}>B</motion.li>
    </motion.ul>
  );
}
