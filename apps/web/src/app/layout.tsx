import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { AccountNav } from '@/components/account-nav';
import { SidebarNav } from '@/components/sidebar-nav';
import { AuthProvider } from '@/lib/auth/auth-provider';
import { QueryProvider } from '@/lib/query-provider';

import './globals.css';

export const metadata: Metadata = {
  title: { default: 'EchoLingo', template: '%s · EchoLingo' },
  description: 'Luyện nói tiếng Anh cùng AI dành cho người Việt',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi">
      <body className="flex min-h-screen flex-col">
        <AuthProvider>
          <header className="flex h-14 items-center justify-between border-b px-4">
            <Link href="/" className="text-lg font-semibold tracking-tight">
              EchoLingo
            </Link>
            <AccountNav />
          </header>
          <div className="flex flex-1">
            <aside className="w-56 shrink-0 border-r">
              <SidebarNav />
            </aside>
            <main className="flex-1 px-6">
              <QueryProvider>{children}</QueryProvider>
            </main>
          </div>
        </AuthProvider>
      </body>
    </html>
  );
}
