'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';

import { fetchCategories } from '@/lib/pronunciation/api';
import { LOAD_FAILED } from '@/lib/pronunciation/labels';

/** The sound groups to practise (the first look at the page; phase 7 adds the problem-sound intro). */
export function CategoryList() {
  const categories = useQuery({
    queryKey: ['pronunciation', 'categories'],
    queryFn: fetchCategories,
  });
  return (
    <section className="mx-auto flex w-full max-w-4xl flex-col gap-6 py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold tracking-tight">Phát âm</h1>
        <p className="text-muted-foreground">
          Chọn nhóm âm người Việt hay gặp khó, nghe câu mẫu, đọc lại và xem từ nào cần sửa.
        </p>
      </header>
      {categories.isError && (
        <p role="alert" className="rounded-xl border bg-card p-4 text-sm">
          {LOAD_FAILED}
        </p>
      )}
      {categories.isPending && (
        <p role="status" className="text-sm text-muted-foreground">
          Đang tải…
        </p>
      )}
      <ul className="grid gap-4 sm:grid-cols-2">
        {categories.data?.map((category) => (
          <li key={category.id}>
            <Link
              href={`/pronunciation/${category.id}`}
              className="flex h-full flex-col gap-2 rounded-xl border bg-card p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-primary hover:shadow-md"
            >
              <span className="text-lg font-semibold">{category.nameVi}</span>
              <span className="text-sm text-muted-foreground">{category.descriptionVi}</span>
              <span className="mt-auto w-fit rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-ink">
                {category.exampleSound}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
