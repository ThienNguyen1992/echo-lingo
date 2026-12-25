import Link from 'next/link';

import { WEAKNESS_COPY, neededText } from '@/lib/weakness/copy';

/** The empty state: never an empty list without words (FR-009, US1 scenario 5). */
export function WeaknessEmpty({ needed }: { needed: number }) {
  const notEnough = needed > 0;
  return (
    <div
      data-testid="weakness-empty"
      className="flex flex-col gap-3 rounded-2xl border border-dashed bg-card p-6 text-sm"
    >
      <p className="font-medium">
        {notEnough ? WEAKNESS_COPY.emptyTitle : WEAKNESS_COPY.noWeaknessTitle}
      </p>
      <p className="text-muted-foreground">
        {notEnough
          ? `${neededText(needed)} ${WEAKNESS_COPY.emptyHint}`
          : WEAKNESS_COPY.noWeaknessHint}
      </p>
      <Link
        href="/talk"
        className="w-fit rounded-lg bg-primary px-4 py-2 text-xs font-medium text-primary-foreground"
      >
        {WEAKNESS_COPY.emptyCta}
      </Link>
    </div>
  );
}
