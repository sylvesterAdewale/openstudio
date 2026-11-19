'use client';

import { motion } from 'motion/react';

export function List() {
  return (
    <ul>
      <motion.li whileHover={{ scale: 1.05 }}>A</motion.li>
      <li>B</li>
    </ul>
  );
}
