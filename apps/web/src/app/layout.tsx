import type { Metadata } from 'next';
import { Be_Vietnam_Pro } from 'next/font/google';
import type { ReactNode } from 'react';

import { AppShell } from '@/components/app-shell';
import { AuthProvider } from '@/lib/auth/auth-provider';
import { QueryProvider } from '@/lib/query-provider';

import './globals.css';
import './motion.css';

// Be Vietnam Pro: the Skillbridge typeface, designed for Vietnamese diacritics.
const beVietnam = Be_Vietnam_Pro({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-be-vietnam',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: 'EchoLingo', template: '%s · EchoLingo' },
  description: 'Luyện nói tiếng Anh cùng AI dành cho người Việt',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // Browser extensions (e.g. screen recorders) add attributes to <html> before React loads;
    // this only silences that one-level mismatch, not the rest of the tree.
    <html lang="vi" suppressHydrationWarning className={beVietnam.variable}>
      <body className="flex min-h-screen flex-col">
        <AuthProvider>
          <QueryProvider>
            <AppShell>{children}</AppShell>
          </QueryProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
