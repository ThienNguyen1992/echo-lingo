'use client';

import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  AudioLines,
  History,
  LayoutDashboard,
  LibraryBig,
  MessagesSquare,
  RotateCcw,
  Settings,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { useAuth } from '@/lib/auth/auth-provider';
import { SIDEBAR_ITEMS } from '@/lib/navigation';
import { getReviewSummary, reviewSummaryKey } from '@/lib/review/review-api';
import { cn } from '@/lib/utils';

const ICONS: Record<string, LucideIcon> = {
  '/dashboard': LayoutDashboard,
  '/talk': MessagesSquare,
  '/topics': LibraryBig,
  '/pronunciation': AudioLines,
  '/review': RotateCcw,
  '/history': History,
  '/settings': Settings,
  '/status': Activity,
};

function NavRow({
  item,
  active,
  badge,
  collapsed,
  onNavigate,
}: {
  item: (typeof SIDEBAR_ITEMS)[number];
  active: boolean;
  badge: number;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const Icon = ICONS[item.href];
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      title={collapsed ? item.label : undefined}
      className={cn(
        'relative flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
        active
          ? 'bg-primary text-primary-foreground shadow-sm'
          : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
      )}
    >
      {Icon ? <Icon aria-hidden className="size-5 shrink-0" /> : null}
      {/* Faded, not removed: the link keeps its name and the icon does not move. */}
      <span
        className={cn(
          'flex-1 whitespace-nowrap transition-opacity duration-200 motion-reduce:transition-none',
          collapsed && 'opacity-0',
        )}
      >
        {item.label}
      </span>
      {badge > 0 ? (
        <span
          data-testid="nav-review-count"
          className={cn(
            'rounded-full px-2 py-0.5 text-xs font-semibold',
            active
              ? 'bg-primary-foreground/20 text-primary-foreground'
              : 'bg-primary/15 text-primary',
            collapsed && 'absolute -top-1 left-6 bg-primary px-1.5 py-0 text-primary-foreground',
          )}
        >
          {badge}
        </span>
      ) : null}
    </Link>
  );
}

/** Sidebar links; `onNavigate` lets the mobile drawer close itself after a tap. */
export function SidebarNav({
  collapsed = false,
  onNavigate,
}: {
  /** Icons only (the closed desktop sidebar). */
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const { user } = useAuth();
  const reviewSummary = useQuery({
    queryKey: reviewSummaryKey,
    queryFn: getReviewSummary,
    enabled: Boolean(user),
    retry: false,
    staleTime: 30_000,
  });
  const reviewBadge = reviewSummary.data
    ? reviewSummary.data.dueNow + reviewSummary.data.newAvailable
    : 0;

  return (
    <nav aria-label="Điều hướng chính" className="flex flex-col gap-1 p-3">
      {SIDEBAR_ITEMS.map((item) => (
        <NavRow
          key={item.href}
          item={item}
          active={pathname === item.href || pathname.startsWith(`${item.href}/`)}
          badge={item.href === '/review' ? reviewBadge : 0}
          collapsed={collapsed}
          onNavigate={onNavigate}
        />
      ))}
    </nav>
  );
}
