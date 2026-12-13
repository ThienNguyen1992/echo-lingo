import { Mic } from 'lucide-react';
import Link from 'next/link';

import { cn } from '@/lib/utils';

/** The orange mark + wordmark of the header, the auth pages and the footer. */
export function BrandLogo({ className, onClick }: { className?: string; onClick?: () => void }) {
  return (
    <Link
      href="/"
      onClick={onClick}
      className={cn('flex items-center gap-2.5 text-lg font-bold tracking-tight', className)}
    >
      <span
        aria-hidden
        className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground shadow-sm"
      >
        <Mic className="size-5" strokeWidth={2.25} />
      </span>
      EchoLingo
    </Link>
  );
}
