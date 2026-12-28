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
import { useMenuCollapsed } from '@/lib/use-menu-collapsed';
import { cn } from '@/lib/utils';

/**
 * Header on every page; the learner area adds a sidebar (on desktop full height with the logo on
 * top, and it can shrink to a column of icons; a slide-over drawer below `lg`). The public pages
 * (landing, sign in/up) stay full width.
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
      <div className="flex flex-1">
        {inApp ? <Sidebar /> : null}
        <div className="flex min-w-0 flex-1 flex-col">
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
              {/* On desktop the learner area shows the logo in the sidebar instead. */}
              <BrandLogo className={inApp ? 'lg:hidden' : undefined} />
            </div>
            <AccountNav />
          </header>
          <main className="min-w-0 flex-1 px-4 sm:px-6">{children}</main>
        </div>
      </div>
      {inApp ? null : <SiteFooter />}
      {drawerOpen ? <MobileDrawer onClose={closeDrawer} returnFocusTo={menuButton} /> : null}
      <ReportReadyToastHost pathname={pathname} inApp={inApp} />
    </>
  );
}

/** The desktop sidebar: full, or shrunk to its icons by the button beside the logo. */
function Sidebar() {
  const [collapsed, toggle] = useMenuCollapsed();
  // Only a press slides: a remembered choice is applied at once on load.
  const [animate, setAnimate] = useState(false);
  const label = collapsed ? 'Mở rộng menu' : 'Thu gọn menu';

  return (
    <aside
      id="app-sidebar"
      className={cn(
        'sticky top-0 hidden h-dvh shrink-0 flex-col overflow-hidden border-r bg-card lg:flex',
        collapsed ? 'w-[4.3125rem]' : 'w-64',
        animate && 'transition-[width] duration-300 ease-in-out motion-reduce:transition-none',
      )}
    >
      <div className="relative flex h-16 shrink-0 items-center border-b px-3">
        <BrandLogo
          className={cn(
            'whitespace-nowrap transition-[opacity,visibility] duration-200 motion-reduce:transition-none',
            collapsed && 'invisible opacity-0',
          )}
        />
        {/* At the right of the logo; shrinking the sidebar slides it to the middle. */}
        <button
          type="button"
          onClick={() => {
            setAnimate(true);
            toggle();
          }}
          aria-label={label}
          title={label}
          aria-expanded={!collapsed}
          aria-controls="app-sidebar"
          className="absolute right-3 grid size-11 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          <Menu aria-hidden className="size-5" />
        </button>
      </div>
      <div className="flex-1 overflow-x-hidden overflow-y-auto">
        <SidebarNav collapsed={collapsed} />
      </div>
    </aside>
  );
}
