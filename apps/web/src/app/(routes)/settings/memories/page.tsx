import type { Metadata } from 'next';
import Link from 'next/link';

import { MemoryList } from '@/components/memory/memory-list';
import { MemorySwitch } from '@/components/memory/memory-switch';
import { MEMORY_COPY as COPY } from '@/lib/memory/copy';

export const metadata: Metadata = { title: COPY.pageTitle };

/** T024 (feature 016, US2): the learner sees, deletes and switches off what the partner remembers. */
export default function MemoriesPage() {
  return (
    <section className="mx-auto flex max-w-3xl flex-col gap-6 py-10">
      <header className="flex flex-col gap-2">
        <Link href="/settings" className="w-fit text-sm text-muted-foreground hover:underline">
          {COPY.back}
        </Link>
        <h1 className="text-3xl font-bold tracking-tight">{COPY.pageTitle}</h1>
        <p className="text-muted-foreground">{COPY.intro}</p>
      </header>
      <MemorySwitch />
      <MemoryList />
    </section>
  );
}
