import type { RepeatNotice as Notice } from '@echo-lingo/contracts';

import { PARTNER_NAME, REPEAT_NOTICE_LABEL } from '@/lib/conversation/messages';

/**
 * T065: the partner's "please say that again" (feature 004 FR-009, FR-010). Shown like a short
 * partner line but marked as temporary: it is not a stored message, not a turn, and the next
 * turn or a reload removes it. Its speech is played by the screen's player, not here.
 */
export function RepeatNotice({ notice }: { notice: Notice }) {
  return (
    <li
      aria-label={REPEAT_NOTICE_LABEL}
      data-testid="repeat-notice"
      data-attempts={notice.attempts}
      className="flex flex-col items-start gap-1"
    >
      <p className="max-w-[85%] rounded-2xl border border-dashed bg-muted/50 px-4 py-2 text-sm">
        <span className="sr-only">{PARTNER_NAME}: </span>
        {notice.text}
      </p>
      <span className="px-1 text-xs text-muted-foreground">
        Tin nhắn tạm, không được lưu vào cuộc trò chuyện
      </span>
    </li>
  );
}
