'use client';

import { IMAGE_THEMES, SessionDetail } from '@echo-lingo/contracts';
import type { ImageThemeChoice } from '@echo-lingo/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import imageTalk from '@/assets/emoji/image-talk.png';
import { PictureTile } from '@/components/picture-tile';
import { apiAuthed, ApiError } from '@/lib/api-client';
import { conversationErrorText } from '@/lib/conversation/messages';
import { IMAGE_TALK_COPY } from '@/lib/images/talk-copy';
import { currentSessionLength } from '@/lib/mc/session-length';
import { markOpenerToSpeak } from '@/lib/voice/replay';

/**
 * T051 (feature 007, US2, FR-016): the Image talk card on "Luyện nói": a theme chip for each of the eight
 * themes, **Bất ngờ** (a theme other than the last one) and **Dùng ảnh của tôi** (the learner's own photo).
 * Choosing one starts the conversation; the partner opens with the photo.
 */
export function ImageTalkCard() {
  const router = useRouter();
  const [starting, setStarting] = useState<ImageThemeChoice | null>(null);
  const [error, setError] = useState<string | null>(null);

  const start = async (theme: ImageThemeChoice) => {
    setStarting(theme);
    setError(null);
    try {
      const session = await apiAuthed('/api/sessions', SessionDetail, {
        method: 'POST',
        body: JSON.stringify({ mode: 'image', theme, lengthMin: currentSessionLength() }),
        headers: { 'content-type': 'application/json' },
      });
      markOpenerToSpeak(session.id);
      router.push(`/talk/${session.id}`);
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.body?.code : undefined;
      setError(conversationErrorText(code ?? 'UPSTREAM_UNAVAILABLE'));
      setStarting(null);
    }
  };

  return (
    <article className="group flex flex-col justify-between gap-4 rounded-2xl border bg-card p-5 shadow-sm transition-shadow hover:shadow-md">
      <div className="flex items-center gap-4">
        <PictureTile image={imageTalk} tint="bg-sky-100 dark:bg-sky-950" className="size-20" />
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-lg font-medium">{IMAGE_TALK_COPY.title}</h2>
          <p className="text-sm text-muted-foreground">{IMAGE_TALK_COPY.description}</p>
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <ThemeChips starting={starting} onChoose={(theme) => void start(theme)} />
        <div className="flex flex-wrap gap-2">
          <ChoiceButton
            label={IMAGE_TALK_COPY.surprise}
            busy={starting === 'surprise'}
            disabled={starting !== null}
            onClick={() => void start('surprise')}
            strong
          />
          <ChoiceButton
            label={IMAGE_TALK_COPY.own}
            busy={starting === 'own'}
            disabled={starting !== null}
            onClick={() => void start('own')}
            strong
          />
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </article>
  );
}

function ThemeChips({
  starting,
  onChoose,
}: {
  starting: ImageThemeChoice | null;
  onChoose: (theme: ImageThemeChoice) => void;
}) {
  return (
    <ul aria-label={IMAGE_TALK_COPY.themes} className="flex flex-wrap gap-2">
      {IMAGE_THEMES.map((theme) => (
        <li key={theme.id}>
          <ChoiceButton
            label={theme.labelVi}
            busy={starting === theme.id}
            disabled={starting !== null}
            onClick={() => onChoose(theme.id)}
          />
        </li>
      ))}
    </ul>
  );
}

function ChoiceButton({
  label,
  busy,
  disabled,
  onClick,
  strong = false,
}: {
  label: string;
  busy: boolean;
  disabled: boolean;
  onClick: () => void;
  strong?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={
        strong
          ? 'rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50'
          : 'rounded-full border px-3 py-1.5 text-sm hover:bg-accent disabled:opacity-50'
      }
    >
      {busy ? IMAGE_TALK_COPY.starting : label}
    </button>
  );
}
