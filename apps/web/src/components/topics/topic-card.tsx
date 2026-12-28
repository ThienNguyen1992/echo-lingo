import type { TopicCard as TopicCardData } from '@echo-lingo/contracts';
import Link from 'next/link';

import { CategoryPicture } from '@/components/topics/category-picture';
import { CATEGORY_LABEL, wordCountLabel } from '@/lib/topics/topic-copy';

/** One topic of the library as a card that opens its detail (FR-006). */
export function TopicCard({ topic }: { topic: TopicCardData }) {
  return (
    <li>
      <Link
        href={`/topics/${topic.id}`}
        className="group flex h-full gap-4 rounded-xl border bg-card p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-primary hover:shadow-md"
      >
        <CategoryPicture category={topic.category} />
        <span className="flex min-w-0 flex-col gap-2">
          <span className="text-lg font-semibold break-words">{topic.title}</span>
          <span className="text-sm text-muted-foreground">{topic.summaryVi}</span>
          <span className="mt-auto flex flex-wrap items-center gap-2 pt-1 text-xs text-muted-foreground">
            <span className="rounded-full bg-brand-soft px-2 py-0.5 font-semibold text-brand-ink">
              {topic.level}
            </span>
            <span>{CATEGORY_LABEL[topic.category]}</span>
            <span>{wordCountLabel(topic.targetWordCount)}</span>
          </span>
        </span>
      </Link>
    </li>
  );
}
