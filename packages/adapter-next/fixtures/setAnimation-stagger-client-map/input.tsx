'use client';

import { useState } from 'react';

export function List({ items }: { items: string[] }) {
  const [open] = useState(true);
  return (
    <ul className="flex flex-col">
      {items.map((item) => (
        <li key={item} className="p-2">
          {item}
        </li>
      ))}
    </ul>
  );
}
