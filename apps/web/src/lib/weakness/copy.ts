/**
 * Vietnamese UI copy for the Weaknesses page and the dashboard card (feature 014, FR-029).
 * No external imports so `node --test` can load it directly.
 */
export const WEAKNESS_COPY = {
  pageTitle: 'Điểm yếu của bạn',
  intro:
    'Những lỗi lặp lại qua các buổi gần đây (30 ngày, tối đa 20 buổi). Danh sách chỉ dựa trên báo cáo đã lưu.',
  loading: 'Đang tải điểm yếu…',
  unavailable: 'Chưa tải được điểm yếu lúc này. Bạn thử lại sau nhé.',
  retry: 'Thử lại',

  saidLabel: 'Bạn nói',
  correctedLabel: 'Câu đã sửa',
  evidenceHeading: 'Ví dụ của bạn',

  trendBetter: 'Đang tiến bộ',
  trendSame: 'Giữ nguyên',
  trendWorse: 'Đang tệ hơn',

  improvedHeading: 'Đã cải thiện',
  improvedHint: 'Không còn xuất hiện trong 5 buổi gần nhất.',

  emptyTitle: 'Chưa đủ lịch sử để tìm điểm yếu',
  emptyHint:
    'Cần ít nhất 3 buổi đã kết thúc và có báo cáo. Một lỗi chỉ gặp một lần không phải điểm yếu.',
  emptyCta: 'Bắt đầu luyện nói',
  noWeaknessTitle: 'Chưa có điểm yếu lặp lại',
  noWeaknessHint: 'Bạn chưa lặp lại một loại lỗi nào đủ nhiều. Cứ tiếp tục luyện nói nhé.',

  cardTitle: 'Điểm yếu',
  cardOpen: 'Xem điểm yếu',
  cardNoHistory: 'Hoàn thành vài buổi có báo cáo để thấy những lỗi bạn hay lặp lại.',
} as const;

/** "4 trong 5 buổi". */
export function sessionCountText(count: number, historySize: number): string {
  return `${count} trong ${historySize} buổi`;
}

/** The empty state: how many more finished sessions with a report are needed. */
export function neededText(needed: number): string {
  return `Cần thêm ${needed} buổi có báo cáo nữa.`;
}

/** The one-line summary on the dashboard card. */
export function cardSummary(weaknessCount: number): string {
  return weaknessCount === 0
    ? 'Chưa có điểm yếu lặp lại nào.'
    : `${weaknessCount} điểm yếu đang lặp lại. Xem và luyện tập.`;
}
