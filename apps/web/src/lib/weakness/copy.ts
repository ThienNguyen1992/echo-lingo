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

  practice: 'Luyện điểm yếu',
  practiceFromReport: 'Bạn có lỗi lặp lại qua nhiều buổi. Luyện riêng những điểm đó nhé.',
  previewIntro: 'Buổi luyện sẽ tập trung vào những phần dưới đây. Bạn bấm Bắt đầu khi đã sẵn sàng.',
  previewLoading: 'Đang chuẩn bị nội dung buổi luyện…',
  previewUnavailable: 'Chưa tải được nội dung buổi luyện lúc này. Bạn thử lại sau nhé.',
  focusHeading: 'Điểm yếu sẽ luyện',
  wordsHeading: 'Từ ôn sẽ dùng lại',
  pronunciationHeading: 'Câu luyện phát âm',
  pronunciationHint: 'Bấm vào một câu để luyện ở trang Phát âm.',
  start: 'Bắt đầu',
  starting: 'Đang tạo buổi luyện…',
  startingHint: 'Việc này có thể mất vài chục giây.',
  later: 'Để sau',
  noWeaknessNow: 'Hiện bạn không còn điểm yếu lặp lại nào để luyện.',

  practisedHeading: 'Điểm yếu đã luyện',
  practisedImprovedHint: 'Ít lỗi hơn mức trung bình của bạn ở các buổi trước.',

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

/** The report of a practice: "0 lỗi trong buổi này" is shown too (FR-022). */
export function practiceCountText(count: number): string {
  return `${count} lỗi trong buổi này`;
}

/** The one-line summary on the dashboard card. */
export function cardSummary(weaknessCount: number): string {
  return weaknessCount === 0
    ? 'Chưa có điểm yếu lặp lại nào.'
    : `${weaknessCount} điểm yếu đang lặp lại. Xem và luyện tập.`;
}
