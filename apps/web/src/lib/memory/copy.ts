/**
 * Vietnamese UI copy of what the partner remembers (feature 016, FR-026).
 * No external imports so `node --test` can load it directly.
 */
export const MEMORY_COPY = {
  pageTitle: 'AI nhớ gì về bạn',
  intro:
    'Sau buổi Trò chuyện tự do hoặc Nói về bức ảnh, bạn AI ghi lại vài điều bạn đã kể để lần sau hỏi thăm. Chỉ bạn xem được danh sách này.',
  settingsHint: 'Xem và xoá những điều bạn AI nhớ về bạn, hoặc bật tắt việc ghi nhớ.',
  settingsLink: 'Xem trí nhớ của AI',
  back: 'Về Cài đặt',

  switchLabel: 'Cho bạn AI ghi nhớ điều bạn kể',
  switchHint:
    'Khi tắt, AI không ghi thêm và không dùng những điều đã nhớ. Danh sách bên dưới vẫn còn cho tới khi bạn xoá.',
  saving: 'Đang lưu…',
  saved: 'Đã lưu. Áp dụng từ câu trả lời sau.',
  saveFailed: 'Chưa lưu được. Bạn thử lại nhé.',

  loading: 'Đang tải trí nhớ…',
  unavailable: 'Chưa tải được trí nhớ lúc này. Bạn thử lại sau nhé.',
  retry: 'Thử lại',
  emptyTitle: 'AI chưa nhớ điều gì về bạn',
  emptyHint:
    'Khi ghi nhớ đang bật, những điều lâu dài bạn kể, như sở thích, việc học hay kế hoạch, sẽ hiện ở đây sau buổi nói có ít nhất 3 câu của bạn.',
  emptyCta: 'Bắt đầu luyện nói',
  listLabel: 'Những điều AI nhớ',
  sourceLabel: 'Bạn đã nói:',

  delete: 'Xoá',
  deleteTitle: 'Xoá điều này khỏi trí nhớ?',
  deleteHint:
    'Bạn AI sẽ không được nhắc lại điều này từ câu trả lời sau. Tin nhắn cũ của bạn vẫn còn trong Lịch sử.',
  deleteConfirm: 'Xoá khỏi trí nhớ',
  deleteCancel: 'Giữ lại',
  deleted: 'Đã xoá khỏi trí nhớ.',
  deleteFailed: 'Chưa xoá được. Bạn thử lại nhé.',

  questionTitle: 'Cho bạn AI nhớ điều bạn kể nhé?',
  question:
    'Bạn AI có thể ghi lại những điều lâu dài bạn kể, như sở thích, việc học hay kế hoạch, để hỏi thăm ở buổi sau. AI không ghi số điện thoại, địa chỉ hay chuyện sức khoẻ. Bạn xem, xoá hoặc tắt bất cứ lúc nào trong Cài đặt, mục “AI nhớ gì về bạn”.',
  turnOn: 'Bật',
  later: 'Để sau',
  turnedOn: 'Đã bật ghi nhớ. Bạn có thể xem, xoá hoặc tắt trong Cài đặt.',
} as const;

const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short' });

/** "23/12/26", in the learner's own time zone. */
export function memoryDate(lastSeenAt: string): string {
  return dateFormat.format(new Date(lastSeenAt));
}
