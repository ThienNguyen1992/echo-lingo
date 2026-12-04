import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { SidebarNav } from '@/components/sidebar-nav';
import { ACCOUNT_ITEMS } from '@/lib/navigation';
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
        <header className="flex h-14 items-center justify-between border-b px-4">
          <Link href="/" className="text-lg font-semibold tracking-tight">
            EchoLingo
          </Link>
          <nav aria-label="Tài khoản" className="flex gap-4 text-sm">
            {ACCOUNT_ITEMS.map((item) => (
              <Link key={item.href} href={item.href} className="hover:underline">
                {item.label}
              </Link>
            ))}
          </nav>
        </header>
        <div className="flex flex-1">
          <aside className="w-56 shrink-0 border-r">
            <SidebarNav />
          </aside>
          <main className="flex-1 px-6">
            <QueryProvider>{children}</QueryProvider>
          </main>
        </div>
      </body>
    </html>
  );
}
