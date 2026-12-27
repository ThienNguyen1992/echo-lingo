'use client';

import { SessionDetail } from '@echo-lingo/contracts';
import type { StaticImageData } from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import freeTalk from '@/assets/emoji/free-talk.png';
import library from '@/assets/emoji/library.png';
import ownTopic from '@/assets/emoji/own-topic.png';
import { SessionLengthPicker } from '@/components/conversation/session-length-picker';
import { ModePicker } from '@/components/corrections/mode-picker';
import { ImageTalkCard } from '@/components/images/image-talk-card';
import { MemoryQuestion } from '@/components/memory/memory-question';
import { PictureTile } from '@/components/picture-tile';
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
          image={library}
          tint="bg-emerald-100 dark:bg-emerald-950"
          title="Chủ đề có sẵn"
          description="Nhập vai theo tình huống có sẵn và luyện từ vựng."
          href="/topics"
          ctaLabel="Chọn chủ đề"
        />
        <ModeLinkCard
          image={ownTopic}
          tint="bg-violet-100 dark:bg-violet-950"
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
    <article className="group flex flex-col justify-between gap-4 rounded-2xl border bg-card p-5 shadow-sm transition-shadow hover:shadow-md">
      <div className="flex flex-col gap-3">
        <PictureTile image={freeTalk} tint="bg-orange-100 dark:bg-orange-950" className="size-20" />
        <h2 className="text-lg font-medium">Trò chuyện tự do</h2>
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
  image,
  tint,
  title,
  description,
  href,
  ctaLabel,
  secondaryHref,
  secondaryLabel,
}: {
  image: StaticImageData;
  tint: string;
  title: string;
  description: string;
  href: string;
  ctaLabel: string;
  secondaryHref?: string;
  secondaryLabel?: string;
}) {
  return (
    <article className="group flex flex-col justify-between gap-4 rounded-2xl border bg-card p-5 shadow-sm transition-shadow hover:shadow-md">
      <div className="flex flex-col gap-3">
        <PictureTile image={image} tint={tint} className="size-20" />
        <h2 className="text-lg font-medium">{title}</h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {/* The button stays last, so the three cards' buttons sit on one line. */}
      <div className="flex flex-col items-start gap-3">
        {secondaryHref && secondaryLabel && (
          <Link
            href={secondaryHref}
            className="text-sm text-muted-foreground underline hover:text-foreground"
          >
            {secondaryLabel}
          </Link>
        )}
        <Link
          href={href}
          className="w-fit rounded-lg border bg-card px-4 py-2 text-sm font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {ctaLabel}
        </Link>
      </div>
    </article>
  );
}
