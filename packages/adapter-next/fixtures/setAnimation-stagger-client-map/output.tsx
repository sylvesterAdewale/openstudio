'use client';

import { useState } from 'react';
import { motion, stagger } from 'motion/react';

export function List({ items }: { items: string[] }) {
  const [open] = useState(true);
  return (
    <motion.ul className="flex flex-col" initial="hidden" animate="visible" variants={{ visible: { transition: { delayChildren: stagger(0.05, { from: "center" }) } } }}>
      {items.map((item) => (
        <motion.li key={item} className="p-2" variants={{ hidden: { opacity: 0, y: 24 }, visible: { opacity: 1, y: 0, transition: { type: "spring", duration: 0.6, bounce: 0.2 } } }}>
          {item}
        </motion.li>
      ))}
    </motion.ul>
  );
}
