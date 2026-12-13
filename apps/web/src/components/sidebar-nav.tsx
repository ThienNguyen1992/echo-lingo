'use client';

import {
  Activity,
  AudioLines,
  History,
  LayoutDashboard,
  LibraryBig,
  MessagesSquare,
  Settings,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { SIDEBAR_ITEMS } from '@/lib/navigation';
import { cn } from '@/lib/utils';

const ICONS: Record<string, LucideIcon> = {
  '/dashboard': LayoutDashboard,
  '/talk': MessagesSquare,
  '/topics': LibraryBig,
  '/pronunciation': AudioLines,
  '/history': History,
  '/settings': Settings,
  '/status': Activity,
};

/** Sidebar links; `onNavigate` lets the mobile drawer close itself after a tap. */
export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Điều hướng chính" className="flex flex-col gap-1 p-3">
      {SIDEBAR_ITEMS.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        const Icon = ICONS[item.href];
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
              active
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
            )}
          >
            {Icon ? <Icon aria-hidden className="size-5 shrink-0" /> : null}
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
