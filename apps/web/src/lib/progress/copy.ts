/**
 * Vietnamese UI copy for the progress dashboard (FB-23).
 * No external imports so `node --test` can load it directly.
 */
export const DASHBOARD_COPY = {
  progressHeading: 'Tiến độ luyện tập',
  windowLabel: 'Khoảng thời gian',
  days7: '7 ngày',
  days30: '30 ngày',
  loadingProgress: 'Đang tải tiến độ…',
  unavailableProgress: 'Chưa tải được số liệu tiến độ lúc này.',

  streakLabel: 'Chuỗi ngày học',
  streakUnit: 'ngày',
  minutesLabel: 'Phút luyện tập',
  minutesUnit: 'phút',
  sessionsSublabel: 'phiên',
  wpmLabel: 'Tốc độ nói trung bình',
  wpmUnit: 'từ/phút',
  pronunciationLabel: 'Điểm phát âm trung bình',
  missingMetric: 'Chưa có',

  emptyTitle: 'Bạn chưa có buổi luyện tập nào trong giai đoạn này.',
  emptyHint: 'Hoàn thành một cuộc trò chuyện hoặc bài phát âm để xem biểu đồ tiến độ tại đây.',
  emptyCta: 'Bắt đầu luyện nói',

  chartHeading: 'Biểu đồ phút luyện tập theo ngày',
  tableCaption: 'Bảng số liệu luyện tập theo ngày',
  colDay: 'Ngày',
  colMinutes: 'Phút luyện tập',
  colSessions: 'Số phiên',
  colWpm: 'Tốc độ nói',
  colPronunciation: 'Điểm phát âm',

  recentHeading: 'Các phiên gần đây',
  recentEmpty: 'Bạn chưa có phiên trò chuyện nào.',
  viewReport: 'Xem báo cáo',
  continueTalk: 'Tiếp tục',
} as const;
