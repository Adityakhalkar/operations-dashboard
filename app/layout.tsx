import './globals.css';
import type { ReactNode } from 'react';

export const metadata = { title: 'Operations overview', description: 'Daily spend, reliability, and services needing attention.' };

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
