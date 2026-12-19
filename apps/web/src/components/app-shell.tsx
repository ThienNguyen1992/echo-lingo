'use client';

import { Menu } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useCallback, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { AccountNav } from '@/components/account-nav';
import { BrandLogo } from '@/components/brand-logo';
import { MobileDrawer } from '@/components/mobile-drawer';
import { ReportReadyToastHost } from '@/components/report/report-ready-toast';
import { SidebarNav } from '@/components/sidebar-nav';
import { SiteFooter } from '@/components/site-footer';
import { isPublicPath } from '@/lib/navigation';

/**
 * Header on every page; the learner area adds a sidebar (fixed on desktop, a slide-over drawer
 * below `lg`). The public pages (landing, sign in/up) stay full width.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const inApp = !isPublicPath(pathname);
  const [openFor, setOpenFor] = useState<string | null>(null);
  // The drawer belongs to the page it was opened on: navigating closes it without an effect.
  const drawerOpen = inApp && openFor === pathname;
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeDrawer = useCallback(() => setOpenFor(null), []);

  return (
    <>
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b bg-card/90 px-4 backdrop-blur sm:px-6">
        <div className="flex items-center gap-2">
          {inApp ? (
            <button
              ref={menuButton}
              type="button"
              onClick={() => setOpenFor(pathname)}
              aria-label="Mở menu"
              aria-expanded={drawerOpen}
              aria-controls="mobile-menu"
              className="grid size-10 place-items-center rounded-lg border bg-card hover:bg-accent lg:hidden"
            >
              <Menu aria-hidden className="size-5" />
            </button>
          ) : null}
          <BrandLogo />
        </div>
        <AccountNav />
      </header>
      <div className="flex flex-1">
        {inApp ? (
          <aside className="sticky top-16 hidden h-[calc(100dvh-4rem)] w-64 shrink-0 overflow-y-auto border-r bg-card lg:block">
            <SidebarNav />
          </aside>
        ) : null}
        <main className="min-w-0 flex-1 px-4 sm:px-6">{children}</main>
      </div>
      {inApp ? null : <SiteFooter />}
      {drawerOpen ? <MobileDrawer onClose={closeDrawer} returnFocusTo={menuButton} /> : null}
      <ReportReadyToastHost pathname={pathname} inApp={inApp} />
    </>
  );
}
