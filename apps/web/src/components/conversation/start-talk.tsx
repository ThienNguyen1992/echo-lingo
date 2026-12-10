'use client';

import { SessionDetail } from '@echo-lingo/contracts';
import { MessagesSquare } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { apiAuthed, ApiError } from '@/lib/api-client';
import { conversationErrorText } from '@/lib/conversation/messages';
import { markOpenerToSpeak } from '@/lib/voice/replay';

/** T040: the modes a learner can start; Free talk only in this release. */
export function StartTalk() {
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setStarting(true);
    setError(null);
    try {
      const session = await apiAuthed('/api/sessions', SessionDetail, {
        method: 'POST',
        body: JSON.stringify({ mode: 'free' }),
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
    <section className="mx-auto flex max-w-2xl flex-col gap-6 py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Luyện nói</h1>
        <p className="text-muted-foreground">Chọn cách bạn muốn trò chuyện với người bạn AI.</p>
      </header>
      <article className="flex flex-col gap-3 rounded-lg border p-5">
        <div className="flex items-center gap-2">
          <MessagesSquare className="size-5" aria-hidden />
          <h2 className="text-lg font-medium">Trò chuyện tự do</h2>
        </div>
        <p className="text-sm text-muted-foreground">
          Nói về bất cứ điều gì bạn thích. Bạn AI nói theo trình độ của bạn và nhẹ nhàng sửa lỗi
          trong câu trả lời.
        </p>
        <button
          type="button"
          onClick={() => void start()}
          disabled={starting}
          className="w-fit rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          {starting ? 'Đang bắt đầu…' : 'Bắt đầu'}
        </button>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </article>
    </section>
  );
}
