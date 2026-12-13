'use client';

import { AudioLines, History, LibraryBig, MessagesSquare } from 'lucide-react';
import Link from 'next/link';

import { useAuth } from '@/lib/auth/auth-provider';

const ACTIONS = [
  {
    href: '/talk',
    icon: MessagesSquare,
    title: 'Luyện nói',
    text: 'Bắt đầu một cuộc trò chuyện mới với bạn AI.',
  },
  {
    href: '/topics',
    icon: LibraryBig,
    title: 'Chủ đề',
    text: 'Chọn tình huống có sẵn hoặc tự tạo chủ đề của riêng bạn.',
  },
  {
    href: '/pronunciation',
    icon: AudioLines,
    title: 'Phát âm',
    text: 'Luyện phát âm từng câu và nhận gợi ý sửa lỗi.',
  },
  {
    href: '/history',
    icon: History,
    title: 'Lịch sử',
    text: 'Xem lại những cuộc trò chuyện trước đây của bạn.',
  },
] as const;

/** The learner's landing screen after sign-in: a greeting and shortcuts to the main screens. */
export function DashboardView() {
  const { user } = useAuth();
  const name = user?.profile.displayName;
  return (
    <section className="mx-auto flex max-w-5xl flex-col gap-8 py-8 sm:py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold tracking-tight">Tổng quan</h1>
        <p className="text-muted-foreground">
          {name ? `Chào ${name}, ` : ''}hôm nay bạn muốn luyện gì?
        </p>
      </header>
      <ul className="grid gap-4 sm:grid-cols-2">
        {ACTIONS.map(({ href, icon: Icon, title, text }) => (
          <li key={href}>
            <Link
              href={href}
              className="flex h-full items-start gap-4 rounded-2xl border bg-card p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-primary hover:shadow-md"
            >
              <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-ink">
                <Icon aria-hidden className="size-6" />
              </span>
              <span className="flex flex-col gap-1">
                <span className="font-semibold">{title}</span>
                <span className="text-sm text-muted-foreground">{text}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="w-fit rounded-lg border border-dashed bg-card px-3 py-1.5 text-sm text-muted-foreground">
        Chuỗi ngày học, thời gian luyện nói và tiến bộ gần đây: tính năng đang được phát triển.
      </p>
    </section>
  );
}
