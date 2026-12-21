import type { McStage } from '@echo-lingo/contracts';

/** Trạng thái hiển thị của nhân vật AI (FR-011). */
export type AvatarState = 'listening' | 'thinking' | 'speaking' | 'idle';

/** Nhãn tiếng Việt luôn hiển thị cho từng trạng thái của nhân vật. */
export const AVATAR_STATE_LABELS: Readonly<Record<AvatarState, string>> = {
  listening: 'Đang nghe',
  thinking: 'Đang nghĩ',
  speaking: 'Đang nói',
  idle: 'Sẵn sàng',
};

export interface AvatarStateInput {
  recording: boolean;
  replying: boolean;
  speaking: boolean;
}

/**
 * T026 (research R9): xác định trạng thái hiển thị của nhân vật từ ba cờ của phiên trò chuyện.
 * Người học bấm giữ nói (kể cả khi ngắt lời) luôn chuyển ngay sang listening.
 */
export function avatarStateOf({ recording, replying, speaking }: AvatarStateInput): AvatarState {
  if (recording) return 'listening';
  if (speaking) return 'speaking';
  if (replying) return 'thinking';
  return 'idle';
}

export interface HappyInput {
  stage: McStage | null | undefined;
  correctionCardsInLastTurn: number | null | undefined;
}

/**
 * T026 (research R9, FR-013): biểu cảm vui xuất hiện khi bạn AI nói trong bước nhận xét / kết thúc,
 * hoặc khi lượt vừa rồi của người học không có thẻ sửa lỗi nào.
 */
export function happyOf({ stage, correctionCardsInLastTurn }: HappyInput): boolean {
  if (stage === 'feedback' || stage === 'closing') return true;
  return correctionCardsInLastTurn === 0;
}

/** Số thẻ sửa lỗi của lượt nói gần nhất của người học; null nếu người học chưa nói lượt nào. */
export function lastTurnCorrectionCount(
  messages: readonly { author: string; corrections?: readonly unknown[] }[],
): number | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (message?.author === 'learner') {
      return message.corrections?.length ?? 0;
    }
  }
  return null;
}
