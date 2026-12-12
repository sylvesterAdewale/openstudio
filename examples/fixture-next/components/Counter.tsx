'use client';

import { useState } from 'react';
import { Header } from '@/components/ui/header';

/** A Client Component that does not pass unknown props to the DOM. */
export function Counter() {
  const [count, setCount] = useState(0);
  return (
    <button
      type="button"
      className="self-center rounded-full bg-zinc-900 px-5 py-2 text-white"
      onClick={() => setCount(count + 1)}
    >
      Clicked {count} times<Header />
    </button>
  );
}
