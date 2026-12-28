'use client';

import { ReplyHint } from '@echo-lingo/contracts';
import { useMutation } from '@tanstack/react-query';
import { Lightbulb } from 'lucide-react';
import { useState } from 'react';

import { apiAuthed, ApiError } from '@/lib/api-client';
import { conversationErrorText } from '@/lib/conversation/messages';

/** The button's words at each level already shown (none, words, sentence starter). */
const NEXT_LABEL = ['Gợi ý', 'Gợi ý thêm', 'Xem câu mẫu'];

/**
 * Help for a stuck learner, one level per press: words, then a sentence starter, then an example
 * answer, so they can try before reading a model answer. One request serves all three levels.
 * The caller gives it a `key` per partner message, which starts it over.
 */
export function ReplyHintPanel({ sessionId, disabled }: { sessionId: string; disabled: boolean }) {
  const [level, setLevel] = useState(0);
  const hint = useMutation({
    mutationFn: () => apiAuthed(`/api/sessions/${sessionId}/hint`, ReplyHint, { method: 'POST' }),
    onSuccess: () => setLevel(1),
  });
  const code = hint.error instanceof ApiError ? hint.error.body?.code : undefined;

  return (
    <div className="flex flex-col items-start gap-1 text-sm">
      <div aria-live="polite">
        {hint.data && <HintLevels hint={hint.data} level={level} />}
        {hint.isError && (
          <p className="text-muted-foreground">{conversationErrorText(code ?? '')}</p>
        )}
      </div>
      {level < NEXT_LABEL.length && (
        <button
          type="button"
          disabled={disabled || hint.isPending}
          onClick={() => (hint.data ? setLevel(level + 1) : hint.mutate())}
          className="flex items-center gap-1.5 rounded-lg border bg-card px-3 py-1.5 text-xs font-medium hover:bg-accent disabled:opacity-50"
        >
          <Lightbulb className="size-3.5" aria-hidden />
          {hint.isPending ? 'Đang nghĩ…' : NEXT_LABEL[level]}
        </button>
      )}
    </div>
  );
}

/** What has been asked for so far: the words, then the sentence starter, then the example. */
function HintLevels({ hint, level }: { hint: ReplyHint; level: number }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-1">
      <dt className="text-muted-foreground">Từ khoá</dt>
      <dd lang="en">{hint.words.join(' · ')}</dd>
      {level > 1 && (
        <>
          <dt className="text-muted-foreground">Mở đầu câu</dt>
          <dd lang="en">{hint.phrase}</dd>
        </>
      )}
      {level > 2 && (
        <>
          <dt className="text-muted-foreground">Câu mẫu</dt>
          <dd lang="en">{hint.example}</dd>
        </>
      )}
    </dl>
  );
}
