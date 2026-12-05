/** Vietnamese texts of the conversation screens (the gateway sends codes, the web picks words). */
const ERROR_TEXT: Record<string, string> = {
  UNAUTHENTICATED: 'Phiên đăng nhập đã hết. Hãy đăng nhập lại.',
  NOT_FOUND: 'Không tìm thấy cuộc trò chuyện này.',
  VALIDATION_FAILED: 'Tin nhắn cần từ 1 đến 1.000 ký tự.',
  RATE_LIMITED: 'Bạn gửi hơi nhanh. Chờ một chút rồi gửi tiếp nhé.',
  SESSION_ENDED: 'Cuộc trò chuyện đã kết thúc.',
  REPLY_IN_PROGRESS: 'Bạn AI đang trả lời, chờ một chút nhé.',
  LLM_UNAVAILABLE: 'Bạn AI chưa trả lời được. Hãy gửi lại tin nhắn.',
  LLM_RATE_LIMITED: 'Bạn AI đang bận. Thử lại sau ít giây nhé.',
  LLM_BLOCKED: 'Bạn AI không thể trả lời tin nhắn này. Hãy thử nói cách khác.',
  UPSTREAM_TIMEOUT: 'Bạn AI trả lời quá lâu. Hãy gửi lại tin nhắn.',
  UPSTREAM_UNAVAILABLE: 'Không kết nối được tới máy chủ. Thử lại sau nhé.',
};

export function conversationErrorText(code: string): string {
  return ERROR_TEXT[code] ?? 'Đã có lỗi xảy ra. Thử lại sau nhé.';
}

export const PARTNER_NAME = 'Sam';
