'use client';

import { SessionDetail } from '@echo-lingo/contracts';
import { BookOpen, MessagesSquare, Sparkles } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { SessionLengthPicker } from '@/components/conversation/session-length-picker';
import { ModePicker } from '@/components/corrections/mode-picker';
import { ImageTalkCard } from '@/components/images/image-talk-card';
import { MemoryQuestion } from '@/components/memory/memory-question';
import { apiAuthed, ApiError } from '@/lib/api-client';
import { conversationErrorText } from '@/lib/conversation/messages';
import { currentSessionLength } from '@/lib/mc/session-length';
import { markOpenerToSpeak } from '@/lib/voice/replay';

/** T065 (FR-025): three ways to start a conversation — free talk, library topic, or own topic. */
export function StartTalk() {
  return (
    <section className="mx-auto flex max-w-5xl flex-col gap-6 py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold tracking-tight">Luyện nói</h1>
        <p className="text-muted-foreground">Chọn cách bạn muốn trò chuyện với người bạn AI.</p>
      </header>
      <MemoryQuestion />
      <ModePicker />
      <SessionLengthPicker />
      <div className="grid gap-4 md:grid-cols-3">
        <FreeTalkCard />
        <ModeLinkCard
          icon={BookOpen}
          title="Chủ đề có sẵn"
          description="Nhập vai theo tình huống có sẵn và luyện từ vựng."
          href="/topics"
          ctaLabel="Chọn chủ đề"
        />
        <ModeLinkCard
          icon={Sparkles}
          title="Tự tạo chủ đề"
          description="Nhập tình huống bạn muốn luyện, AI tạo kịch bản và từ vựng phù hợp trình độ của bạn."
          href="/topics/new"
          ctaLabel="Tạo chủ đề mới"
          secondaryHref="/topics?tab=mine"
          secondaryLabel="Chủ đề của tôi"
        />
      </div>
      <ImageTalkCard />
    </section>
  );
}

function FreeTalkCard() {
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setStarting(true);
    setError(null);
    try {
      const session = await apiAuthed('/api/sessions', SessionDetail, {
        method: 'POST',
        body: JSON.stringify({ mode: 'free', lengthMin: currentSessionLength() }),
        headers: { 'content-type': 'application/json' },
      });
      markOpenerToSpeak(session.id);
      router.push(`/talk/${session.id}`);
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.body?.code : undefined;
      setError(conversationErrorText(code ?? 'UPSTREAM_UNAVAILABLE'));
      setStarting(false);
    }
  };

  return (
    <article className="flex flex-col justify-between gap-4 rounded-lg border bg-card p-5">
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <MessagesSquare className="size-5 shrink-0" aria-hidden />
          <h2 className="text-lg font-medium">Trò chuyện tự do</h2>
        </div>
        <p className="text-sm text-muted-foreground">
          Nói về bất cứ điều gì bạn thích. Bạn AI nói theo trình độ của bạn và nhẹ nhàng sửa lỗi
          trong câu trả lời.
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={() => void start()}
          disabled={starting}
          className="w-fit rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          {starting ? 'Đang bắt đầu…' : 'Bắt đầu'}
        </button>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </article>
  );
}

function ModeLinkCard({
  icon: Icon,
  title,
  description,
  href,
  ctaLabel,
  secondaryHref,
  secondaryLabel,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  href: string;
  ctaLabel: string;
  secondaryHref?: string;
  secondaryLabel?: string;
}) {
  return (
    <article className="flex flex-col justify-between gap-4 rounded-lg border bg-card p-5">
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <Icon className="size-5 shrink-0" aria-hidden />
          <h2 className="text-lg font-medium">{title}</h2>
        </div>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href={href}
          className="w-fit rounded-lg border bg-card px-4 py-2 text-sm font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {ctaLabel}
        </Link>
        {secondaryHref && secondaryLabel && (
          <Link
            href={secondaryHref}
            className="text-sm text-muted-foreground underline hover:text-foreground"
          >
            {secondaryLabel}
          </Link>
        )}
      </div>
    </article>
  );
}
