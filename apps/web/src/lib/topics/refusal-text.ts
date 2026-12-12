/**
 * T057 (feature 005, US3): fixed polite Vietnamese texts for TopicRefusal and the daily
 * generation limit. No imports, so `node --test` can load it directly.
 */

const REFUSAL_TEXT: Record<string, string> = {
  sexual:
    'Chủ đề có nội dung nhạy cảm về tình dục nên mình chưa thể luyện được. Bạn hãy thử một tình huống giao tiếp khác nhé.',
  violence:
    'Chủ đề có yếu tố bạo lực nên không phù hợp để luyện nói trên ứng dụng. Bạn hãy chọn một tình huống đời thường hoặc công việc khác nhé.',
  self_harm:
    'Chủ đề liên quan đến tự làm hại bản thân nên ứng dụng không thể tạo bài luyện tập. Bạn hãy thử một chủ đề giao tiếp an toàn hơn nhé.',
  hate: 'Chủ đề có nội dung công kích hoặc kỳ thị nên mình không thể hỗ trợ. Bạn hãy đổi sang một tình huống lịch sự hơn nhé.',
  illegal:
    'Chủ đề liên quan đến hành vi vi phạm pháp luật nên không thể dùng để luyện tập. Bạn hãy chọn một tình huống hợp pháp và gần gũi hơn nhé.',
  not_a_situation:
    'Mô tả này chưa phải là một tình huống hội thoại cụ thể để nhập vai. Bạn hãy viết rõ bạn muốn nói chuyện với ai hoặc trong bối cảnh nào nhé.',
};

export function refusalText(reason: string): string {
  return (
    REFUSAL_TEXT[reason] ??
    'Chủ đề này chưa phù hợp để luyện hội thoại. Bạn hãy thử một tình huống khác nhé.'
  );
}

function waitDuration(seconds: number): string {
  const sec = Math.max(1, Math.ceil(seconds));
  if (sec < 60) return `${sec} giây`;
  const hours = Math.floor(sec / 3600);
  const minutes = Math.ceil((sec % 3600) / 60);
  if (hours === 0) return `${Math.ceil(sec / 60)} phút`;
  return minutes > 0 && minutes < 60 ? `${hours} giờ ${minutes} phút` : `${hours} giờ`;
}

export function limitReachedText(retryAfterSec: number): string {
  return `Bạn đã dùng hết lượt tạo chủ đề mới trong 24 giờ qua. Bạn có thể tạo lại sau ${waitDuration(retryAfterSec)} nhé.`;
}
