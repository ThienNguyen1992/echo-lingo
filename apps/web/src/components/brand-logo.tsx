import Link from 'next/link';

import { cn } from '@/lib/utils';

/** The mark (a parrot: it listens and repeats, like an echo) + wordmark of the header, drawer and footer. */
export function BrandLogo({ className, onClick }: { className?: string; onClick?: () => void }) {
  return (
    <Link
      href="/"
      onClick={onClick}
      className={cn('flex items-center gap-2.5 text-lg font-bold tracking-tight', className)}
    >
      <ParrotMark className="size-10" />
      EchoLingo
    </Link>
  );
}

/** The parrot of the logo, without the name. */
function ParrotMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 36 36" className={cn('shrink-0', className)}>
      <path fill="#b45f00" d="M13 8C12 3.5 16 1 21 1.5c-1.8 1.2-2.3 2.8-2 5.5Z" />
      <path
        className="fill-primary"
        d="M16 6c7.5 0 12.5 5 12.5 12 0 9-6 16-15 16C7 34 4 28 4 20 4 11.5 9 6 16 6Z"
      />
      <circle cx="20" cy="15.5" r="5.8" fill="#fff3e0" />
      <circle cx="20.8" cy="15.5" r="2.3" fill="#191919" />
      <path
        fill="#b45f00"
        d="M26 11.5c5.5-.3 8.5 4 6.7 11.2-.3 1-1.3 1-1.7.1-1-2.3-2.7-3.5-5.3-4.3Z"
      />
    </svg>
  );
}
