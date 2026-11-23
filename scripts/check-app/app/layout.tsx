import type { ReactNode } from 'react';
import './globals.css';

export const metadata = { title: 'Fixture' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-white text-zinc-900 antialiased">{children}</body>
    </html>
  );
}
